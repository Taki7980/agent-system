import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import {
  INSTALL_SCRIPT,
  SOURCE_ROUTER_SCRIPT,
  createIsolatedHome,
  runNode,
  runRouterJson,
  toForwardSlash,
} from './helpers.mjs';

let iso;
let routerPath;

before(() => {
  iso = createIsolatedHome('agent-sys-router-');
  // Run installer to populate isolated home; verification exit code is tested in install-verify.test.mjs.
  runNode(INSTALL_SCRIPT, [], { env: iso.env });
  routerPath = path.join(iso.homeDir, '.agents', 'scripts', 'skill-router.js');
  const installedSkillsDir = path.join(iso.homeDir, '.agents', 'skills');
  assert.ok(fs.existsSync(routerPath), `Missing installed router at ${routerPath}`);
  assert.ok(fs.existsSync(installedSkillsDir), 'Missing installed skills');
  assert.ok(fs.existsSync(path.join(installedSkillsDir, 'ast-grep', 'SKILL.md')), 'Missing installed ast-grep skill');
  assert.ok(fs.existsSync(path.join(installedSkillsDir, 'debug', 'SKILL.md')), 'Missing installed debug skill');
  assert.equal(
    fs.existsSync(path.join(iso.homeDir, '.agents', 'skills-archive')),
    false,
    'Legacy skills-archive directory must not be installed'
  );
});

after(() => {
  if (iso) iso.cleanup();
});

test('explicit ast-grep routes to flat .agents/skills/ast-grep/SKILL.md', () => {
  const expectedSuffix = '/.agents/skills/ast-grep/SKILL.md';
  for (const query of [
    'use ast-grep to rewrite console.log calls',
    'use /ast-grep on src/',
    'use $ast-grep on src/',
    'use the ast-grep skill to find empty catch blocks',
  ]) {
    const out = runRouterJson(routerPath, query, { env: iso.env });
    assert.ok(
      out.skills.includes('ast-grep'),
      `Expected ast-grep in skills for ${JSON.stringify(query)}, got ${JSON.stringify(out)}`
    );
    assert.ok(
      out.paths.some((p) => toForwardSlash(p).startsWith(iso.homeFwd) && toForwardSlash(p).endsWith(expectedSuffix)),
      `Expected path ending with ${expectedSuffix} inside ${iso.homeFwd}, got ${JSON.stringify(out.paths)}`
    );
    assert.equal(out.hint, 'If relevant: ' + out.paths.map(p => toForwardSlash(p).replace(iso.homeFwd + '/', '~/')).join(', '));
    assert.ok(out.hint.includes('.agents/skills/ast-grep/SKILL.md'));
    assert.equal(out.hint.includes('skills-archive'), false, `Unexpected archive reference in hint: ${out.hint}`);
  }
});

test('debug and gsd-debug aliases resolve by path to .agents/skills/debug/SKILL.md', () => {
  const expectedSuffix = '/.agents/skills/debug/SKILL.md';

  for (const query of [
    'use gsd-debug to investigate this failure',
    'use /gsd-debug on this regression',
    'use $gsd-debug on this regression',
    'use /debug to investigate this failure',
    'use $debug to investigate this failure',
    'use the debug skill to investigate this failure',
  ]) {
    const out = runRouterJson(routerPath, query, { env: iso.env });
    const matchingPaths = out.paths.filter((p) => {
      const fwd = toForwardSlash(p);
      return fwd.startsWith(iso.homeFwd) && fwd.endsWith(expectedSuffix);
    });
    assert.equal(
      matchingPaths.length,
      1,
      `Expected single path ending with ${expectedSuffix} for ${JSON.stringify(query)}, got ${JSON.stringify(out)}`
    );
  }

  // Mentioning both aliases in the same prompt should deduplicate by path
  const bothOut = runRouterJson(routerPath, 'use gsd-debug and /debug together', { env: iso.env });
  const bothMatching = bothOut.paths.filter((p) => toForwardSlash(p).endsWith(expectedSuffix));
  assert.equal(
    bothMatching.length,
    1,
    `Expected deduplicated single path for ${expectedSuffix}, got ${JSON.stringify(bothOut)}`
  );
});

test('no unrelated skills leak into trivial or standard engineering prompts', () => {
  const trivialPrompts = [
    'fix typo in README',
    'what is kubernetes',
    'rename this variable',
    'check git status',
    'explain what a circuit breaker is',
  ];
  for (const prompt of trivialPrompts) {
    const out = runRouterJson(routerPath, prompt, { env: iso.env });
    assert.deepEqual(out.skills, [], `Expected no skills for ${JSON.stringify(prompt)}, got ${JSON.stringify(out)}`);
    assert.deepEqual(out.paths, []);
  }

  const standardPrompts = [
    {
      prompt: 'debug why login is flaky',
      expected: 'diagnosing-bugs',
      forbidden: ['debug', 'gsd-debug', 'ast-grep'],
    },
    {
      prompt: 'optimize slow postgres query with explain analyze and composite index',
      expected: 'database-engineering',
      forbidden: ['debug', 'ast-grep'],
    },
    {
      prompt: 'review my code changes in this PR',
      expected: 'code-review',
      forbidden: ['gsd-code-review', 'github-code-review', 'code-review-graph', 'debug'],
    },
    {
      prompt: 'design a rest api with idempotency and pagination',
      expected: 'api-design',
      forbidden: ['api-and-interface-design', 'debug', 'ast-grep'],
    },
    {
      prompt: 'search for function calls and rewrite helper names across src',
      expected: null,
      forbidden: ['ast-grep', 'code-review-graph', 'debug'],
    },
  ];
  for (const { prompt, expected, forbidden } of standardPrompts) {
    const out = runRouterJson(routerPath, prompt, { env: iso.env });
    if (expected) {
      assert.deepEqual(
        out.skills,
        [expected],
        `Expected only ${expected} for ${JSON.stringify(prompt)}, got ${JSON.stringify(out)}`
      );
      assert.ok(
        out.paths.some(
          (p) =>
            toForwardSlash(p).startsWith(iso.homeFwd) &&
            toForwardSlash(p).endsWith(`/.agents/skills/${expected}/SKILL.md`)
        ),
        `Expected flat skill path for ${expected}, got ${JSON.stringify(out.paths)}`
      );
    }
    const leaked = out.skills.filter((s) => forbidden.includes(s));
    assert.deepEqual(
      leaked,
      [],
      `Unrelated skills leaked for ${JSON.stringify(prompt)}: ${JSON.stringify(out)}`
    );
    const archivePaths = out.paths.filter((p) => toForwardSlash(p).includes('/skills-archive/'));
    assert.deepEqual(
      archivePaths,
      [],
      `Unexpected archive path returned for ${JSON.stringify(prompt)}: ${JSON.stringify(out)}`
    );
  }
});

test('supplied exact skill paths only suppress redundant text', () => {
  const file = toForwardSlash(iso.homeDir) + '/.agents/skills/modernize/SKILL.md';
  const query = prompt => runRouterJson(routerPath, prompt, { env: iso.env, host: 'antigravity' });
  const result = query('use /modernize from ' + file);
  assert.deepEqual(result.paths, [file]);
  assert.equal(result.hint, '');
  const short = '~/.agents/skills/modernize/SKILL.md';
  assert.equal(query('use /modernize from ' + short).hint, '');
  assert.ok(query('use /modernize from ' + file + '.bak').hint.includes(short));
  const mixed = query('use /modernize and /council from ' + file);
  assert.match(mixed.hint, /council\/SKILL.md/);
  assert.ok(!mixed.hint.includes('modernize/SKILL.md'));
});

test('multi-skill hints preserve every path with one shared root', () => {
  for (const host of ['codex', 'claude', 'opencode', 'antigravity']) {
    const out = runRouterJson(routerPath, 'use /modernize and /full-send and /council', { env: iso.env, host });
    assert.equal(out.paths.length, 3);
    const root = toForwardSlash(iso.homeDir) + '/.agents/skills/';
    const prefix = 'If relevant under ~/.agents/skills/: ';
    assert.ok(out.hint.startsWith(prefix));
    assert.deepEqual(out.hint.slice(prefix.length).split(', ').map(file => root + file), out.paths);
  }
});

test('T3 replay messages leave the first live skill hint available', () => {
  for (const host of ['codex', 'antigravity', 'claude']) {
    const opts = { env: iso.env, host, session: 'replay-test' };
    for (const header of [
      'Context handoff (full_thread_summary):\nProvider context handoff. Thread: abc',
      'Context handoff (delta_since_target_last_seen):\nProvider context handoff. Thread: abc',
      '[Historical user; user_message; thread=abc; status=completed]',
      'Delegated task node:delegated-task:a in child thread thread:delegated-task:b (Review) [completed]:',
      'Delegated task node:delegated-task:a (Remote Task) [completed]:',
      'Delegated task node:delegated-task:a in child thread thread:delegated-task:b [failed]:',
    ]) {
      const result = runRouterJson(routerPath, header + '\nreview this PR and use /modernize', opts);
      assert.deepEqual(result.skills, []);
      assert.equal(result.hint, '');
    }
    // Handoff with a live User message tail routes only the tail, ignoring historical skill mentions
    const handoffWithTail = runRouterJson(
      routerPath,
      'Context handoff (delta_since_target_last_seen):\nProvider context handoff. Thread: abc\n[Historical assistant]\nMentioned skill-creator and /pptx\n\nUser message:\nwhat is kubernetes',
      opts
    );
    assert.deepEqual(handoffWithTail.skills, []);
    assert.equal(handoffWithTail.hint, '');
    const handoffWithRealSkill = runRouterJson(
      routerPath,
      'Context handoff (delta_since_target_last_seen):\nProvider context handoff. Thread: abc\n[Historical assistant]\nMentioned /pptx\n\nUser message:\n/modernize',
      { ...opts, session: 'replay-handoff-tail' }
    );
    assert.deepEqual(handoffWithRealSkill.skills, ['modernize']);
    assert.deepEqual(runRouterJson(routerPath, '/modernize', opts).skills, ['modernize']);
  }
});

test('home cache isolation prevents cross-home skill cache and session leakage', () => {
  const sharedTmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-sys-shared-tmp-'));
  const sharedTmpDir = path.join(sharedTmpRoot, 'shared tmp');
  fs.mkdirSync(sharedTmpDir, { recursive: true });

  const isoA = createIsolatedHome('agent-sys-home-a-', { withSpaces: true, sharedTmpDir });
  const isoB = createIsolatedHome('agent-sys-home-b-', { withSpaces: true, sharedTmpDir });

  try {
    const writeSkill = (homeDir, name, description) => {
      const skillDir = path.join(homeDir, '.agents', 'skills', name);
      fs.mkdirSync(skillDir, { recursive: true });
      fs.writeFileSync(
        path.join(skillDir, 'SKILL.md'),
        `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`
      );
    };
    const installRouter = (homeDir) => {
      const dst = path.join(homeDir, '.agents', 'scripts', 'skill-router.js');
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(SOURCE_ROUTER_SCRIPT, dst);
      return dst;
    };

    writeSkill(isoA.homeDir, 'home-a-only-skill', 'Skill present only in isolated home A');
    writeSkill(isoA.homeDir, 'shared-test-skill', 'Shared skill installed in both homes');
    const routerA = installRouter(isoA.homeDir);

    writeSkill(isoB.homeDir, 'home-b-only-skill', 'Skill present only in isolated home B');
    writeSkill(isoB.homeDir, 'shared-test-skill', 'Shared skill installed in both homes');
    const routerB = installRouter(isoB.homeDir);

    // Populate cache and session state in Home A
    const outA = runRouterJson(routerA, 'use home-a-only-skill', { env: isoA.env });
    assert.deepEqual(outA.skills, ['home-a-only-skill']);
    assert.ok(toForwardSlash(outA.paths[0]).startsWith(isoA.homeFwd));

    const sessA1 = runRouterJson(routerA, 'use shared-test-skill', { env: isoA.env, session: 'same-session-id' });
    assert.deepEqual(sessA1.skills, ['shared-test-skill']);
    const sessA2 = runRouterJson(routerA, 'use shared-test-skill', { env: isoA.env, session: 'same-session-id' });
    assert.deepEqual(sessA2.skills, [], 'same home + same session should dedupe');

    // Home B shares the exact same os.tmpdir() but must NOT read Home A's index cache or session state
    const crossLeak = runRouterJson(routerB, 'use home-a-only-skill', { env: isoB.env });
    assert.deepEqual(
      crossLeak.skills,
      [],
      `Home A skill leaked into Home B via shared tmpdir cache: ${JSON.stringify(crossLeak)}`
    );

    const outB = runRouterJson(routerB, 'use home-b-only-skill', { env: isoB.env });
    assert.deepEqual(outB.skills, ['home-b-only-skill']);
    assert.ok(toForwardSlash(outB.paths[0]).startsWith(isoB.homeFwd));

    const sessB1 = runRouterJson(routerB, 'use shared-test-skill', { env: isoB.env, session: 'same-session-id' });
    assert.deepEqual(
      sessB1.skills,
      ['shared-test-skill'],
      'Home B with same session id must not be suppressed by Home A session dedupe'
    );
    assert.ok(toForwardSlash(sessB1.paths[0]).startsWith(isoB.homeFwd));
  } finally {
    isoA.cleanup();
    isoB.cleanup();
    fs.rmSync(sharedTmpRoot, { recursive: true, force: true });
  }
});

test('sample new skills route accurately across hosts', () => {
  const cases = [
    // Five newly added domain skills (natural domain prompts + explicit mentions across hosts)
    { query: 'build a deterministic agent evals harness with golden datasets and LLM-as-judge graders', expected: 'agent-evals-harness', host: 'claude' },
    { query: 'use agent-evals-harness for this benchmark', expected: 'agent-evals-harness', host: 'codex' },
    { query: 'manage parallel branches with git worktree and stacked pull requests using update-refs', expected: 'git-worktrees-stacked-prs', host: 'codex' },
    { query: 'use git-worktrees-stacked-prs here', expected: 'git-worktrees-stacked-prs', host: 'opencode' },
    { query: 'build a stdio mcp server in typescript with strict zod schemas and stdout hygiene', expected: 'mcp-server-engineering', host: 'opencode' },
    { query: 'use mcp-server-engineering for this tool', expected: 'mcp-server-engineering', host: 'antigravity' },
    { query: 'author terraform cloud iac modules with remote locked state and moved blocks', expected: 'terraform-cloud-iac', host: 'antigravity' },
    { query: 'use terraform-cloud-iac for this module', expected: 'terraform-cloud-iac', host: 'claude' },
    { query: 'author a windows powershell 5.1 script with LiteralPath quoting and LASTEXITCODE', expected: 'windows-powershell-engineering', host: 'claude' },
    { query: 'use windows-powershell-engineering on this ps1 script', expected: 'windows-powershell-engineering', host: 'codex' },
    { query: 'rebase this PR', expected: 'modernize', host: 'codex' },
    { query: 'rebase my pull request onto main', expected: 'modernize', host: 'claude' },
    // Additional recent skills
    { query: 'full send this change', expected: 'full-send', host: 'claude' },
    { query: 'full stop when the PR is ready', expected: 'full-stop', host: 'codex' },
    { query: 'monitor this pull request', expected: 'babysit-pr', host: 'claude' },
    { query: 'take over this branch', expected: 'takeover', host: 'opencode' },
    { query: 'catch me up', expected: 'catch-up', host: 'antigravity' },
    { query: 'teach me this subsystem', expected: 'teach', host: 'claude' },
    { query: 'apply poteto-mode here', expected: 'poteto-mode', host: 'codex' },
    { query: 'use unslop on this draft', expected: 'unslop', host: 'claude' },
    { query: 'use coderabbit-review on this PR', expected: 'coderabbit-review', host: 'claude' },
    { query: 'use principle-prove-it-works before finishing', expected: 'principle-prove-it-works', host: 'codex' },
    { query: 'use sol-loop to review this change', expected: 'sol-loop', host: 'opencode' },
    { query: 'design a rest api with idempotency and pagination', expected: 'api-design', host: 'claude' },
    { query: 'our server crashes under traffic spikes when downstream stripe times out', expected: 'resilience-patterns', host: 'codex' },
    // Flattened skills routed under unified ~/.agents/skills
    { query: 'find every call using ast-grep structural search', expected: 'ast-grep', host: 'claude' },
    { query: 'query callers_of and importers_of with code-review-graph', expected: 'code-review-graph', host: 'codex' },
    { query: 'build a python mcp server with @mcp.tool', expected: 'fastmcp', host: 'opencode' },
  ];

  for (const { query, expected, host } of cases) {
    const out = runRouterJson(routerPath, query, { env: iso.env, host });
    assert.ok(
      out.skills.includes(expected),
      `Expected ${expected} on host ${host} for ${JSON.stringify(query)}, got ${JSON.stringify(out)}`
    );
    assert.ok(
      out.paths.some(
        (p) =>
          toForwardSlash(p).startsWith(iso.homeFwd) &&
          toForwardSlash(p).endsWith(`/.agents/skills/${expected}/SKILL.md`)
      ),
      `Expected flat skill path for ${expected}, got ${JSON.stringify(out.paths)}`
    );
  }
});

test('Antigravity routes changed inputs and deduplicates repeated model steps', () => {
  function invoke(invocationNum, lastUserInput) {
    const input = JSON.stringify({ invocationNum, lastUserInput, conversationId: 'steps' });
    const result = runNode(routerPath, ['--antigravity'], { env: iso.env, input });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).injectSteps?.[0].systemMessage.systemMessage;
  }
  assert.match(invoke(0, '/ast-grep'), /ast-grep\/SKILL.md/);
  assert.equal(invoke(1, '/ast-grep'), undefined);
  assert.match(invoke(2, '/modernize'), /modernize\/SKILL.md/);
  assert.match(invoke(3, '/ast-grep'), /ast-grep\/SKILL.md/);
});

test('no-tool instructions suppress automatic hints but keep explicit requests', () => {
  const query = prompt => runRouterJson(routerPath, prompt, { env:iso.env, host:'antigravity' });
  assert.equal(query('Benchmark. Without tools, reply with 42.').hint, '');
  assert.equal(query('Do not use any tools. Explain benchmark results.').hint, '');
  assert.ok(query('Benchmark this API').skills.includes('performance-engineering'));
  assert.ok(query('No tools. Use /ast-grep').skills.includes('ast-grep'));
});

test('T3 wrapper tags do not leak boilerplate into skill routing', () => {
  const wrapped = '<t3_code_instructions>\n## T3 Code devices\nUse device_open on a remote Mac. Another machine: t3_environment_links, orchestrator_capabilities.\n</t3_code_instructions>\n\n<user_request>\nWhat is kubernetes?\n</user_request><runtime_info>Running in T3 Code.</runtime_info>';
  const out = runRouterJson(routerPath, wrapped, { env: iso.env, host: 'antigravity' });
  assert.deepEqual(out.skills, [], `T3 wrapper leaked skills: ${JSON.stringify(out)}`);

  const wrappedExplicit = '<t3_code_instructions>\nUse device_open on a remote Mac.\n</t3_code_instructions>\n\n<user_request>\nuse /ast-grep\n</user_request><runtime_info>Running in T3 Code.</runtime_info>';
  const outExplicit = runRouterJson(routerPath, wrappedExplicit, { env: iso.env, host: 'antigravity' });
  assert.deepEqual(outExplicit.skills, ['ast-grep']);
});
