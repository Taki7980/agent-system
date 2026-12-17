import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import vm from 'node:vm';
import {
  INSTALL_SCRIPT,
  REPO_ROOT,
  createIsolatedHome,
  listSkillDirs,
  runNode,
  toForwardSlash,
} from './helpers.mjs';

const SHIPPED_SKILLS_DIR = path.join(REPO_ROOT, 'skills');

let iso;
let router;
let docs;
let skillFolders;

function loadRouterInIsolatedHome(routerPath, isolated) {
  const require = createRequire(import.meta.url);
  const src = fs.readFileSync(routerPath, 'utf8');
  const patched = src.replace(
    /\bmain\(\);\s*$/,
    '\nmodule.exports = { buildIndex, formatAntigravity, route, skillPath, scorePrompt, normSkillName, frontmatter };\n'
  );
  assert.notEqual(patched, src, `Expected trailing main(); in ${routerPath}`);

  const envProcess = new Proxy(process, {
    get(target, prop) {
      if (prop === 'env') return isolated.env;
      const val = target[prop];
      return typeof val === 'function' ? val.bind(target) : val;
    },
  });

  const mod = { exports: {} };
  vm.runInNewContext(
    patched,
    {
      require,
      process: envProcess,
      module: mod,
      exports: mod.exports,
      __filename: routerPath,
      __dirname: path.dirname(routerPath),
      Buffer,
      console,
      performance,
      URL,
      setTimeout,
      clearTimeout,
    },
    { filename: routerPath }
  );
  return mod.exports;
}

function collectNestedSkillFiles(skillsRoot) {
  const nested = [];
  function walk(dir, depth) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (entry.isFile() && entry.name.toLowerCase() === 'skill.md' && depth > 1) {
        nested.push({
          relPath: toForwardSlash(path.relative(skillsRoot, full)),
          dirName: path.basename(dir),
        });
      }
    }
  }
  walk(skillsRoot, 0);
  return nested.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

function formatMisses(misses) {
  return misses
    .map(
      (m) =>
        `  - [${m.label}] prompt=${JSON.stringify(m.prompt)} expected=${m.expectedPath} picked=${JSON.stringify(m.picked)} actualPaths=${JSON.stringify(m.actualPaths)}`
    )
    .join('\n');
}

function assertExactRouteBatch(cases, indexedDocs, routerApi) {
  const misses = [];
  for (const { label, prompt, expectedPath } of cases) {
    assert.ok(fs.existsSync(expectedPath), `Expected skill file does not exist in fixture: ${expectedPath}`);
    const picked = routerApi.route(prompt, indexedDocs);
    const actualPaths = picked.map((name) => toForwardSlash(routerApi.skillPath(name, indexedDocs)));
    if (picked.length !== 1 || actualPaths[0] !== expectedPath) {
      misses.push({ label, prompt, expectedPath, picked, actualPaths });
    }
  }
  assert.equal(
    misses.length,
    0,
    `${misses.length}/${cases.length} exact route miss(es):\n${formatMisses(misses)}`
  );
}

before(() => {
  iso = createIsolatedHome('agent-sys-catalog-');
  const result = runNode(INSTALL_SCRIPT, [], { env: iso.env });
  assert.equal(result.status, 0, result.stderr || result.stdout);

  const installedSkillsDir = path.join(iso.homeDir, '.agents', 'skills');
  for (const [relDir, decoyName] of [
    [path.join('ast-grep', 'nested-decoy'), 'nested-decoy'],
    [path.join('debug', 'sub', 'deep-decoy'), 'deep-decoy'],
  ]) {
    const nested = path.join(installedSkillsDir, relDir);
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(nested, 'SKILL.md'), `---\nname: ${decoyName}\ndescription: Fixture\n---\n`);
  }

  const routerPath = path.join(iso.homeDir, '.agents', 'scripts', 'skill-router.js');
  assert.ok(fs.existsSync(routerPath), `Missing installed router at ${routerPath}`);
  assert.ok(fs.existsSync(installedSkillsDir), 'Missing installed skills directory');
  assert.equal(
    fs.existsSync(path.join(iso.homeDir, '.agents', 'skills-archive')),
    false,
    'Legacy skills-archive directory must not be installed'
  );

  router = loadRouterInIsolatedHome(routerPath, iso);
  docs = router.buildIndex(undefined, false);

  skillFolders = listSkillDirs(SHIPPED_SKILLS_DIR);
});

after(() => {
  if (iso) iso.cleanup();
});

test('catalog indexes all 591 shipped flat skills in isolated home with no nested docs', () => {
  assert.ok(skillFolders.length >= 591, `Expected >= 591 shipped skills, found ${skillFolders.length}`);

  const installedSkillsDir = path.join(iso.homeDir, '.agents', 'skills');
  const installedSkills = listSkillDirs(installedSkillsDir);
  assert.deepEqual(installedSkills, skillFolders);
  assert.equal(fs.existsSync(path.join(iso.homeDir, '.agents', 'skills-archive')), false);

  // Every indexed path must stay isolated inside iso.homeFwd (never real user home)
  const leaked = docs.filter((d) => !toForwardSlash(d.filePath).startsWith(`${iso.homeFwd}/`));
  assert.equal(
    leaked.length,
    0,
    `Indexed skill paths escaped isolated temp home: ${JSON.stringify(leaked.map((d) => d.filePath))}`
  );

  // Only top-level skills/<folder>/SKILL.md documents should be indexed (no nested decoys)
  const skillsDocs = docs.filter((d) => toForwardSlash(d.filePath).includes('/.agents/skills/'));
  assert.equal(skillsDocs.length, skillFolders.length);

  const nestedIndexed = skillsDocs.filter(
    (d) => !/\/\.agents\/skills\/[^/]+\/SKILL\.md$/.test(toForwardSlash(d.filePath))
  );
  assert.equal(
    nestedIndexed.length,
    0,
    `Nested skill documents must not be indexed: ${JSON.stringify(nestedIndexed.map((d) => d.filePath))}`
  );

  const nestedFiles = collectNestedSkillFiles(installedSkillsDir);
  assert.ok(nestedFiles.length >= 2, 'Expected isolated nested SKILL.md decoy fixtures to verify exclusion');
  const indexedPathSet = new Set(docs.map((d) => toForwardSlash(d.filePath)));
  for (const nf of nestedFiles) {
    const installedNestedPath = `${iso.homeFwd}/.agents/skills/${nf.relPath}`;
    assert.equal(
      indexedPathSet.has(installedNestedPath),
      false,
      `Nested skill document was indexed: ${installedNestedPath}`
    );
  }
});

test('all shipped skills resolve exact paths via /folder and $folder', () => {
  const cases = [];
  for (const folder of skillFolders) {
    const expectedPath = `${iso.homeFwd}/.agents/skills/${folder}/SKILL.md`;
    cases.push({ label: `skill:${folder}`, prompt: `use /${folder}`, expectedPath });
    cases.push({ label: `skill:${folder}`, prompt: `/${folder}`, expectedPath });
    cases.push({ label: `skill:${folder}`, prompt: `use $${folder}`, expectedPath });
    cases.push({ label: `skill:${folder}`, prompt: `$${folder}`, expectedPath });
  }
  assertExactRouteBatch(cases, docs, router);
});

test('all frontmatter aliases resolve exact paths via /alias and $alias', () => {
  const folderNorms = new Set(skillFolders.map((name) => router.normSkillName(name)));
  const cases = [];
  let aliasCount = 0;

  for (const folder of skillFolders) {
    const skillFile = path.join(SHIPPED_SKILLS_DIR, folder, 'SKILL.md');
    const head = fs.readFileSync(skillFile, 'utf8').slice(0, 4096);
    const { fm } = router.frontmatter(head);
    for (const alias of fm.aliases?.split(',').map(name => name.trim()) || []) {
      assert.ok(!folderNorms.has(router.normSkillName(alias)), alias);
      const expectedPath = `${iso.homeFwd}/.agents/skills/${folder}/SKILL.md`;
      for (const prefix of ['/', '$']) {
        cases.push({ label: alias, prompt: prefix + alias, expectedPath });
      }
    }
    if (!fm.name) continue;
    const fmNorm = router.normSkillName(fm.name);
    if (fmNorm === router.normSkillName(folder)) continue;
    assert.equal(
      folderNorms.has(fmNorm),
      false,
      `Frontmatter alias ${fm.name} in ${folder} collides with another skill folder`
    );

    aliasCount++;
    const expectedPath = `${iso.homeFwd}/.agents/skills/${folder}/SKILL.md`;
    cases.push({ label: `alias:${folder}->${fm.name}`, prompt: `use /${fm.name}`, expectedPath });
    cases.push({ label: `alias:${folder}->${fm.name}`, prompt: `/${fm.name}`, expectedPath });
    cases.push({ label: `alias:${folder}->${fm.name}`, prompt: `use $${fm.name}`, expectedPath });
    cases.push({ label: `alias:${folder}->${fm.name}`, prompt: `$${fm.name}`, expectedPath });
  }

  assert.ok(aliasCount > 0, 'Expected skill frontmatter aliases');
  assertExactRouteBatch(cases, docs, router);
});

test('nested skill decoys never resolve when queried via /name or $name', () => {
  const nestedFiles = collectNestedSkillFiles(path.join(iso.homeDir, '.agents', 'skills'));
  const uniqueNestedNames = [...new Set(nestedFiles.map((nf) => nf.dirName))].sort();
  assert.ok(uniqueNestedNames.length >= 2);

  const nestedHits = [];
  for (const name of uniqueNestedNames) {
    for (const prompt of [`/${name}`, `$${name}`, `use /${name}`, `use $${name}`]) {
      const picked = router.route(prompt, docs);
      for (const skill of picked) {
        const resolved = toForwardSlash(router.skillPath(skill, docs));
        if (/\/\.agents\/skills\/.+\/.+\/SKILL\.md$/.test(resolved) || skill === name) {
          nestedHits.push({ prompt, skill, resolved });
        }
      }
    }
  }
  assert.deepEqual(nestedHits, [], `Nested skill documents were routed: ${JSON.stringify(nestedHits)}`);
});

test('unknown slash commands and unknown explicit mentions stay quiet', () => {
  const quietPrompts = [
    '/nonexistent-command',
    '/unknown-skill-xyz',
    '/does-not-exist-12345 with arguments',
    '/compact',
    '/clear',
    '/status',
    'use /nonexistent-skill-xyz',
    'use $nonexistent-skill-xyz',
    'apply /totally-unknown-command-123 here',
    'apply $totally-unknown-command-123 here',
  ];

  const unexpected = [];
  for (const prompt of quietPrompts) {
    const picked = router.route(prompt, docs);
    if (picked.length > 0) {
      unexpected.push({ prompt, picked });
    }
  }
  assert.deepEqual(unexpected, [], `Expected quiet routing for unknown slash commands: ${JSON.stringify(unexpected)}`);
});

test('skill names and instruction bodies are unique across the flat catalog', () => {
  const shippedNested = collectNestedSkillFiles(SHIPPED_SKILLS_DIR);
  assert.deepEqual(shippedNested, [], `Unexpected nested SKILL.md in repo skills/: ${JSON.stringify(shippedNested)}`);

  const names = new Map();
  const bodies = new Map();
  const files = listSkillDirs(SHIPPED_SKILLS_DIR).map((n) => path.join(n, 'SKILL.md'));
  for (const file of files) {
    const text = fs.readFileSync(path.join(SHIPPED_SKILLS_DIR, file), 'utf8');
    const name = router.normSkillName(router.frontmatter(text).fm.name);
    const body = text.replace(/^---[\s\S]*?\n---/, '').replace(/\s+/g, ' ').trim();
    assert.ok(name && body, file);
    for (const [index, key] of [[names, name], [bodies, body]]) {
      assert.ok(!index.has(key), 'Duplicate skills: ' + index.get(key) + ' and ' + file);
      index.set(key, file);
    }
  }
});

test('skill instructions avoid credential dumps and tokenized asset links', () => {
  const unsafe = [
    /\bgh auth (?:token|status\b[^\n]*--show-token)/i,
    /\b(?:cat|type)\s+(?:~\/)?\.git-credentials\b/i,
    /^\s*(?:echo|print|Write-Host)\s+["']?[^$\n]*\$\{?(?:GITHUB_TOKEN|API_KEY|DB_PASSWORD|PASS)\b/im,
    /(?:[?&]|%26|&#x26;|&amp;)token(?:=|%3d)[a-f0-9-]{36}/i,
  ];
  for (const folder of listSkillDirs(SHIPPED_SKILLS_DIR)) {
    const file = path.join(SHIPPED_SKILLS_DIR, folder, 'SKILL.md');
    const text = fs.readFileSync(file, 'utf8');
    for (const pattern of unsafe) assert.ok(!pattern.test(text), file);
  }
  for (const name of ['llms-full.md', 'llms-txt.md']) {
    const file = path.join(SHIPPED_SKILLS_DIR, 'unsloth', 'references', name);
    assert.ok(!unsafe.at(-1).test(fs.readFileSync(file, 'utf8')), file);
  }
});

test('Antigravity routes every library skill on later invocations without native links', () => {
  assert.ok(!fs.existsSync(path.join(iso.homeDir, '.gemini/config/skills')));
  for (const name of skillFolders) {
    const result = router.formatAntigravity({ invocationNum: 3, lastUserInput: '/' + name }, docs);
    assert.ok(result.injectSteps?.[0].systemMessage.systemMessage.includes('/' + name + '/SKILL.md'), name);
  }
});
