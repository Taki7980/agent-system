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

const SHIPPED_ACTIVE_DIR = path.join(REPO_ROOT, 'skills');
const SHIPPED_HERMES_DIR = path.join(REPO_ROOT, 'skills-archive', 'hermes');

let iso;
let router;
let docs;
let activeFolders;
let hermesFolders;

function loadRouterInIsolatedHome(routerPath, isolated) {
  const require = createRequire(import.meta.url);
  const src = fs.readFileSync(routerPath, 'utf8');
  const patched = src.replace(
    /\bmain\(\);\s*$/,
    '\nmodule.exports = { buildIndex, route, skillPath, scorePrompt, normSkillName, frontmatter };\n'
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

function collectNestedHermesSkillFiles(hermesRoot) {
  const nested = [];
  function walk(dir, depth) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (entry.isFile() && entry.name.toLowerCase() === 'skill.md' && depth > 1) {
        nested.push({
          relPath: toForwardSlash(path.relative(hermesRoot, full)),
          dirName: path.basename(dir),
        });
      }
    }
  }
  walk(hermesRoot, 0);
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
  const nested = path.join(iso.homeDir, '.agents', 'skills-archive', 'hermes', 'ast-grep', 'nested-decoy');
  fs.mkdirSync(nested, { recursive: true });
  fs.writeFileSync(path.join(nested, 'SKILL.md'), '---\nname: nested-decoy\ndescription: Fixture\n---\n');

  const routerPath = path.join(iso.homeDir, '.agents', 'scripts', 'skill-router.js');
  assert.ok(fs.existsSync(routerPath), `Missing installed router at ${routerPath}`);
  assert.ok(fs.existsSync(path.join(iso.homeDir, '.agents', 'skills')), 'Missing installed active skills');
  assert.ok(
    fs.existsSync(path.join(iso.homeDir, '.agents', 'skills-archive', 'hermes')),
    'Missing installed Hermes archive'
  );

  router = loadRouterInIsolatedHome(routerPath, iso);
  docs = router.buildIndex(undefined, false);

  activeFolders = listSkillDirs(SHIPPED_ACTIVE_DIR);
  hermesFolders = listSkillDirs(SHIPPED_HERMES_DIR).filter((name) => !name.startsWith('_'));
});

after(() => {
  if (iso) iso.cleanup();
});

test('catalog indexes all shipped 269 active + 334 Hermes skills in isolated home with no nested Hermes docs', () => {
  assert.ok(activeFolders.length >= 269, `Expected >= 269 shipped active skills, found ${activeFolders.length}`);
  assert.ok(hermesFolders.length >= 334, `Expected >= 334 shipped Hermes skills, found ${hermesFolders.length}`);

  const installedActive = listSkillDirs(path.join(iso.homeDir, '.agents', 'skills'));
  const installedHermes = listSkillDirs(path.join(iso.homeDir, '.agents', 'skills-archive', 'hermes')).filter(
    (name) => !name.startsWith('_')
  );
  assert.deepEqual(installedActive, activeFolders);
  assert.deepEqual(installedHermes, hermesFolders);

  // Every indexed path must stay isolated inside iso.homeFwd (never real user home)
  const leaked = docs.filter((d) => !toForwardSlash(d.filePath).startsWith(`${iso.homeFwd}/`));
  assert.equal(
    leaked.length,
    0,
    `Indexed skill paths escaped isolated temp home: ${JSON.stringify(leaked.map((d) => d.filePath))}`
  );

  // No nested Hermes documents should be indexed
  const hermesDocs = docs.filter((d) => toForwardSlash(d.filePath).includes('/skills-archive/hermes/'));
  assert.equal(hermesDocs.length, hermesFolders.length);

  const nestedIndexed = hermesDocs.filter(
    (d) => !/\/skills-archive\/hermes\/[^/]+\/SKILL\.md$/.test(toForwardSlash(d.filePath))
  );
  assert.equal(
    nestedIndexed.length,
    0,
    `Nested Hermes documents must not be indexed: ${JSON.stringify(nestedIndexed.map((d) => d.filePath))}`
  );

  const nestedFiles = collectNestedHermesSkillFiles(path.join(iso.homeDir, '.agents', 'skills-archive', 'hermes'));
  assert.ok(nestedFiles.length > 0, 'Expected isolated nested Hermes SKILL.md fixtures to verify exclusion');
  const indexedPathSet = new Set(docs.map((d) => toForwardSlash(d.filePath)));
  for (const nf of nestedFiles) {
    const installedNestedPath = `${iso.homeFwd}/.agents/skills-archive/hermes/${nf.relPath}`;
    assert.equal(
      indexedPathSet.has(installedNestedPath),
      false,
      `Nested Hermes document was indexed: ${installedNestedPath}`
    );
  }
});

test('all shipped active skills resolve exact paths via /folder and $folder', () => {
  const cases = [];
  for (const folder of activeFolders) {
    const expectedPath = `${iso.homeFwd}/.agents/skills/${folder}/SKILL.md`;
    cases.push({ label: `active:${folder}`, prompt: `use /${folder}`, expectedPath });
    cases.push({ label: `active:${folder}`, prompt: `/${folder}`, expectedPath });
    cases.push({ label: `active:${folder}`, prompt: `use $${folder}`, expectedPath });
    cases.push({ label: `active:${folder}`, prompt: `$${folder}`, expectedPath });
  }
  assertExactRouteBatch(cases, docs, router);
});

test('all shipped Hermes skills resolve exact paths via /folder and $folder', () => {
  const cases = [];
  for (const folder of hermesFolders) {
    const expectedPath = `${iso.homeFwd}/.agents/skills-archive/hermes/${folder}/SKILL.md`;
    cases.push({ label: `hermes:${folder}`, prompt: `use /${folder}`, expectedPath });
    cases.push({ label: `hermes:${folder}`, prompt: `/${folder}`, expectedPath });
    cases.push({ label: `hermes:${folder}`, prompt: `use $${folder}`, expectedPath });
    cases.push({ label: `hermes:${folder}`, prompt: `$${folder}`, expectedPath });
  }
  assertExactRouteBatch(cases, docs, router);
});

test('all Hermes archive aliases resolve exact paths via /alias and $alias', () => {
  const activeNorms = new Set(activeFolders.map((name) => router.normSkillName(name)));
  const cases = [];
  let aliasCount = 0;

  for (const folder of hermesFolders) {
    const skillFile = path.join(SHIPPED_HERMES_DIR, folder, 'SKILL.md');
    const head = fs.readFileSync(skillFile, 'utf8').slice(0, 4096);
    const { fm } = router.frontmatter(head);
    if (!fm.name) continue;
    if (router.normSkillName(fm.name) === router.normSkillName(folder)) continue;
    if (activeNorms.has(router.normSkillName(fm.name))) continue;

    aliasCount++;
    const expectedPath = `${iso.homeFwd}/.agents/skills-archive/hermes/${folder}/SKILL.md`;
    cases.push({ label: `alias:${folder}->${fm.name}`, prompt: `use /${fm.name}`, expectedPath });
    cases.push({ label: `alias:${folder}->${fm.name}`, prompt: `/${fm.name}`, expectedPath });
    cases.push({ label: `alias:${folder}->${fm.name}`, prompt: `use $${fm.name}`, expectedPath });
    cases.push({ label: `alias:${folder}->${fm.name}`, prompt: `$${fm.name}`, expectedPath });
  }

  assert.ok(aliasCount > 0, 'Expected Hermes archive frontmatter aliases');
  assertExactRouteBatch(cases, docs, router);
});

test('nested Hermes documents never resolve when queried via /name or $name', () => {
  const nestedFiles = collectNestedHermesSkillFiles(path.join(iso.homeDir, '.agents', 'skills-archive', 'hermes'));
  const uniqueNestedNames = [...new Set(nestedFiles.map((nf) => nf.dirName))].sort();
  assert.ok(uniqueNestedNames.length > 0);

  const nestedHits = [];
  for (const name of uniqueNestedNames) {
    for (const prompt of [`use /${name}`, `use $${name}`]) {
      const picked = router.route(prompt, docs);
      for (const skill of picked) {
        const resolved = toForwardSlash(router.skillPath(skill, docs));
        if (/\/skills-archive\/hermes\/.+\/.+\/SKILL\.md$/.test(resolved)) {
          nestedHits.push({ prompt, skill, resolved });
        }
      }
    }
  }
  assert.deepEqual(nestedHits, [], `Nested Hermes documents were routed: ${JSON.stringify(nestedHits)}`);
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

test('skill names and instruction bodies are unique across both catalogs', () => {
  const names = new Map();
  const bodies = new Map();
  for (const root of [SHIPPED_ACTIVE_DIR, SHIPPED_HERMES_DIR]) {
    const files = [...listSkillDirs(root).map(n => path.join(n, 'SKILL.md')),
      ...collectNestedHermesSkillFiles(root).map(f => f.relPath)];
    for (const file of files) {
      const text = fs.readFileSync(path.join(root, file), 'utf8');
      const name = router.normSkillName(router.frontmatter(text).fm.name);
      const body = text.replace(/^---[\s\S]*?\n---/, '').replace(/\s+/g, ' ').trim();
      assert.ok(name && body, file);
      for (const [index, key] of [[names, name], [bodies, body]]) {
        assert.ok(!index.has(key), 'Duplicate skills: ' + index.get(key) + ' and ' + file);
        index.set(key, file);
      }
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
  for (const root of [SHIPPED_ACTIVE_DIR, SHIPPED_HERMES_DIR]) {
    for (const folder of listSkillDirs(root)) {
      const file = path.join(root, folder, 'SKILL.md');
      const text = fs.readFileSync(file, 'utf8');
      for (const pattern of unsafe) assert.ok(!pattern.test(text), file);
    }
  }
  for (const name of ['llms-full.md', 'llms-txt.md']) {
    const file = path.join(SHIPPED_HERMES_DIR, 'unsloth', 'references', name);
    assert.ok(!unsafe.at(-1).test(fs.readFileSync(file, 'utf8')), file);
  }
});
