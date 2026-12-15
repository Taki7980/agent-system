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
  assert.ok(fs.existsSync(routerPath), `Missing installed router at ${routerPath}`);
  assert.ok(fs.existsSync(path.join(iso.homeDir, '.agents', 'skills')), 'Missing installed skills');
  assert.ok(
    fs.existsSync(path.join(iso.homeDir, '.agents', 'skills-archive', 'hermes')),
    'Missing installed Hermes archive'
  );
});

after(() => {
  if (iso) iso.cleanup();
});

test('Hermes explicit ast-grep routes to archived ast-grep SKILL.md', () => {
  for (const query of [
    'use ast-grep to rewrite console.log calls',
    'use /ast-grep on src/',
    'use the ast-grep skill to find empty catch blocks',
  ]) {
    const out = runRouterJson(routerPath, query, { env: iso.env });
    assert.ok(
      out.skills.includes('ast-grep'),
      `Expected ast-grep in skills for ${JSON.stringify(query)}, got ${JSON.stringify(out)}`
    );
    const expectedSuffix = '/skills-archive/hermes/ast-grep/SKILL.md';
    assert.ok(
      out.paths.some((p) => toForwardSlash(p).startsWith(iso.homeFwd) && toForwardSlash(p).endsWith(expectedSuffix)),
      `Expected path ending with ${expectedSuffix} inside ${iso.homeFwd}, got ${JSON.stringify(out.paths)}`
    );
    assert.ok(out.hint.includes('skills-archive/hermes/ast-grep/SKILL.md'));
  }
});

test('debug and gsd-debug aliases resolve by path to skills-archive/hermes/debug/SKILL.md', () => {
  const expectedSuffix = '/skills-archive/hermes/debug/SKILL.md';

  for (const query of [
    'use gsd-debug to investigate this failure',
    'use /gsd-debug on this regression',
    'use /debug to investigate this failure',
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

test('no unrelated Hermes skills leak into trivial or standard engineering prompts', () => {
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
    ['debug why login is flaky', 'diagnosing-bugs'],
    ['optimize slow postgres query with explain analyze and composite index', 'database-engineering'],
    ['review my code changes in this PR', 'review-agent'],
    ['design a rest api with idempotency and pagination', 'api-design'],
    ['search for function calls and rewrite helper names across src', null],
  ];
  for (const [prompt, expectedSkill] of standardPrompts) {
    const out = runRouterJson(routerPath, prompt, { env: iso.env });
    if (expectedSkill) {
      assert.ok(
        out.skills.includes(expectedSkill),
        `Expected ${expectedSkill} for ${JSON.stringify(prompt)}, got ${JSON.stringify(out)}`
      );
    }
    const hermesPaths = out.paths.filter((p) => toForwardSlash(p).includes('/skills-archive/hermes/'));
    assert.deepEqual(
      hermesPaths,
      [],
      `Unrelated Hermes skills leaked for ${JSON.stringify(prompt)}: ${JSON.stringify(out)}`
    );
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
          toForwardSlash(p).endsWith(`/skills/${expected}/SKILL.md`)
      ),
      `Expected active skill path for ${expected}, got ${JSON.stringify(out.paths)}`
    );
  }
});
