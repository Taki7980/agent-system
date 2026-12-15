#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOME_DIR = path.resolve(process.env.AGENT_SYSTEM_HOME || os.homedir());
const ALL_TOOLS = ['claude', 'codex', 'opencode', 't3', 'gemini', 'rtk'];

function printHelp() {
  console.log(`Usage: node verify.mjs [options]
  --skip-archive    Skip verifying archived Hermes skills and Hermes routing
  --skip-skills     Skip verifying active/archived skills, router checks, and token-audit
  --tools=...       Comma-separated subset of: ${ALL_TOOLS.join(',')} or all (default: all)
  -h, --help        Show this help message`);
}

function parseArgs(argv) {
  const opts = {
    skipSkills: false,
    skipArchive: false,
    tools: new Set(ALL_TOOLS),
  };
  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else if (arg === '--skip-skills') {
      opts.skipSkills = true;
    } else if (arg === '--skip-archive') {
      opts.skipArchive = true;
    } else if (arg.startsWith('--tools=')) {
      const val = arg.slice('--tools='.length).trim();
      if (val.toLowerCase() === 'all') {
        opts.tools = new Set(ALL_TOOLS);
        continue;
      }
      const selected = val.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      if (selected.length === 0) {
        throw new Error(`No tools specified in --tools. Valid: ${ALL_TOOLS.join(', ')}, all`);
      }
      for (const t of selected) {
        if (!ALL_TOOLS.includes(t)) {
          throw new Error(`Unknown tool "${t}" in --tools. Valid: ${ALL_TOOLS.join(', ')}, all`);
        }
      }
      opts.tools = new Set(selected);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return opts;
}

function sha256(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function listSkillDirs(dir) {
  if (!fs.existsSync(dir)) return [];
  const names = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    if (fs.existsSync(path.join(dir, e.name, 'SKILL.md'))) names.push(e.name);
  }
  return names.sort();
}

function formatMissingNames(names, limit = 20) {
  if (names.length <= limit) return names.join(', ');
  return `${names.slice(0, limit).join(', ')} (+${names.length - limit} more)`;
}

function sameExistingPath(a, b) {
  if (!a || !b) return false;
  try {
    if (fs.existsSync(a) && fs.existsSync(b)) {
      return fs.realpathSync(a) === fs.realpathSync(b);
    }
  } catch {}
  const ra = path.resolve(a);
  const rb = path.resolve(b);
  return process.platform === 'win32' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

function findBinary(name) {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', '.ps1', ''] : [''];
  const dirs = [
    path.join(HOME_DIR, '.local', 'bin'),
    path.join(os.homedir(), '.local', 'bin'),
    ...(process.platform === 'win32' && process.env.APPDATA ? [path.join(process.env.APPDATA, 'npm')] : []),
    ...(process.env.PATH || '').split(path.delimiter).filter(Boolean),
  ];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext);
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
      } catch {}
    }
  }
  return null;
}

function formatSpawnFailure(res) {
  return res.error?.message || res.stderr || res.stdout || `exit ${res.status}`;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Argument error: ${err.message}`);
    process.exit(1);
  }

  const failures = [];
  const check = (cond, msg) => {
    if (!cond) failures.push(msg);
  };

  // 1. Rules + SHA-256 sync
  const agentsMd = path.join(HOME_DIR, '.agents', 'AGENTS.md');
  const prefsMd = path.join(HOME_DIR, '.agents', 'preferences.md');
  check(fs.existsSync(agentsMd), `Missing ${agentsMd}`);
  check(fs.existsSync(prefsMd), `Missing ${prefsMd}`);

  if (opts.tools.has('claude')) {
    check(fs.existsSync(path.join(HOME_DIR, '.claude', 'CLAUDE.md')), 'Missing ~/.claude/CLAUDE.md');
  }
  if (fs.existsSync(agentsMd)) {
    const baseHash = sha256(agentsMd);
    if (opts.tools.has('codex')) {
      const p = path.join(HOME_DIR, '.codex', 'AGENTS.md');
      check(fs.existsSync(p) && sha256(p) === baseHash, '~/.codex/AGENTS.md missing or out of sync with ~/.agents/AGENTS.md');
    }
    if (opts.tools.has('opencode')) {
      const p = path.join(HOME_DIR, '.config', 'opencode', 'AGENTS.md');
      check(fs.existsSync(p) && sha256(p) === baseHash, '~/.config/opencode/AGENTS.md missing or out of sync with ~/.agents/AGENTS.md');
    }
    if (opts.tools.has('gemini')) {
      const p = path.join(HOME_DIR, '.gemini', 'config', 'plugins', 'dev-efficiency', 'rules', 'AGENTS.md');
      check(fs.existsSync(p) && sha256(p) === baseHash, '~/.gemini/config/plugins/dev-efficiency/rules/AGENTS.md missing or out of sync with ~/.agents/AGENTS.md');
    }
  }

  // 2. Skills & Archive (dynamically verified against shipped repo skills)
  const repoActiveDir = path.join(REPO_ROOT, 'skills');
  const repoHermesDir = path.join(REPO_ROOT, 'skills-archive', 'hermes');
  const shippedActive = listSkillDirs(repoActiveDir);
  const shippedHermes = listSkillDirs(repoHermesDir);

  let activeCount = 0;
  let claudeSkillCount = 0;
  let archiveCount = 0;
  if (!opts.skipSkills) {
    check(shippedActive.length > 0, `No shipped active skills found in ${repoActiveDir}`);
    const activeDir = path.join(HOME_DIR, '.agents', 'skills');
    const missingActive = shippedActive.filter((name) => !fs.existsSync(path.join(activeDir, name, 'SKILL.md')));
    activeCount = listSkillDirs(activeDir).length;
    check(
      missingActive.length === 0,
      `Missing ${missingActive.length}/${shippedActive.length} active skill(s) in ${activeDir}: ${formatMissingNames(missingActive)}`
    );

    if (opts.tools.has('claude')) {
      const csDir = path.join(HOME_DIR, '.claude', 'skills');
      if (fs.existsSync(csDir)) {
        for (const e of fs.readdirSync(csDir)) {
          if (fs.existsSync(path.join(csDir, e, 'SKILL.md'))) claudeSkillCount++;
        }
      }
      check(claudeSkillCount > 0, `Expected linked skills in ${csDir}, found ${claudeSkillCount}`);
    }

    if (!opts.skipArchive) {
      check(shippedHermes.length > 0, `No shipped Hermes skills found in ${repoHermesDir}`);
      const archDir = path.join(HOME_DIR, '.agents', 'skills-archive', 'hermes');
      if (fs.existsSync(path.join(repoHermesDir, 'INDEX.md'))) {
        check(fs.existsSync(path.join(archDir, 'INDEX.md')), `Missing ${path.join(archDir, 'INDEX.md')}`);
      }
      const missingHermes = shippedHermes.filter((name) => !fs.existsSync(path.join(archDir, name, 'SKILL.md')));
      archiveCount = listSkillDirs(archDir).length;
      check(
        missingHermes.length === 0,
        `Missing ${missingHermes.length}/${shippedHermes.length} archived Hermes skill(s) in ${archDir}: ${formatMissingNames(missingHermes)}`
      );
    }
  }

  // 3. Skill router v5 self-test, audit, Hermes query & token-audit --env
  const routerPath = path.join(HOME_DIR, '.agents', 'scripts', 'skill-router.js');
  check(fs.existsSync(routerPath), `Missing ${routerPath}`);
  if (opts.tools.has('claude')) {
    const shimPath = path.join(HOME_DIR, '.claude', 'hooks', 'skill-router.js');
    check(fs.existsSync(shimPath), `Missing ${shimPath}`);
  }

  const tokenAuditPath = path.join(HOME_DIR, '.agents', 'scripts', 'token-audit.js');
  check(fs.existsSync(tokenAuditPath), `Missing ${tokenAuditPath}`);

  let isolatedTmp = null;
  if (process.env.AGENT_SYSTEM_HOME) {
    isolatedTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-system-verify-'));
  }

  try {
    const testEnv = {
      ...process.env,
      HOME: HOME_DIR,
      USERPROFILE: HOME_DIR,
      ...(isolatedTmp ? { TMP: isolatedTmp, TEMP: isolatedTmp, TMPDIR: isolatedTmp } : {}),
    };

    if (fs.existsSync(routerPath) && !opts.skipSkills) {
      for (const flag of ['--test', '--audit']) {
        const r = spawnSync(process.execPath, [routerPath, flag], { encoding: 'utf8', env: testEnv });
        check(r.status === 0, `skill-router.js ${flag} failed: ${formatSpawnFailure(r)}`);
        if (r.status === 0) console.log(`  [PASS] ${(r.stdout || '').trim().split(/\r?\n/)[0]}`);
      }

      if (!opts.skipArchive) {
        const expectedAstGrep = path.join(HOME_DIR, '.agents', 'skills-archive', 'hermes', 'ast-grep', 'SKILL.md');
        const q = spawnSync(process.execPath, [routerPath, '--json', '--query', 'use ast-grep'], {
          encoding: 'utf8',
          env: testEnv,
          cwd: HOME_DIR,
        });
        if (q.status !== 0) {
          failures.push(`skill-router.js --json --query 'use ast-grep' failed: ${formatSpawnFailure(q)}`);
        } else {
          let parsed = null;
          try {
            parsed = JSON.parse(q.stdout || '');
          } catch (err) {
            failures.push(`skill-router.js --json --query 'use ast-grep' returned invalid JSON: ${err.message}`);
          }
          if (parsed) {
            const hasSkill = Array.isArray(parsed.skills) && parsed.skills.includes('ast-grep');
            const paths = Array.isArray(parsed.paths) ? parsed.paths : [];
            const matchedPath = paths.find((p) => typeof p === 'string' && sameExistingPath(p, expectedAstGrep));
            const ok = hasSkill && Boolean(matchedPath && fs.existsSync(matchedPath));
            check(
              ok,
              `skill-router.js --json --query 'use ast-grep' did not resolve ${expectedAstGrep} (skills=${JSON.stringify(parsed.skills || [])}, paths=${JSON.stringify(paths)})`
            );
            if (ok) console.log(`  [PASS] skill-router.js --json --query 'use ast-grep' -> ${matchedPath}`);
          }
        }
      }
    }

    if (fs.existsSync(tokenAuditPath) && !opts.skipSkills) {
      const ta = spawnSync(process.execPath, [tokenAuditPath, '--env'], { encoding: 'utf8', env: testEnv });
      check(ta.status === 0, `token-audit.js --env failed: ${formatSpawnFailure(ta)}`);
      if (ta.status === 0) console.log('  [PASS] token-audit.js --env ok');
    }

    // 4. Memory selftests
    for (const script of ['memory-capture.js', 'memory-guard.js', 'memory-recall.js']) {
      const sp = path.join(HOME_DIR, '.agents', 'memory', script);
      check(fs.existsSync(sp), `Missing ${sp}`);
      if (fs.existsSync(sp)) {
        const r = spawnSync(process.execPath, [sp, '--selftest'], { encoding: 'utf8', env: testEnv });
        check(r.status === 0, `${script} --selftest failed: ${formatSpawnFailure(r)}`);
        if (r.status === 0) console.log(`  [PASS] ${script}: ${(r.stdout || '').trim()}`);
      }
    }
  } finally {
    if (isolatedTmp) {
      try { fs.rmSync(isolatedTmp, { recursive: true, force: true }); } catch {}
    }
  }

  // 5. JSON parsing & unresolved placeholder check across selected tool configs
  // Optional MCP files (e.g. ~/.claude.json when codegraph/ai-workflow binaries are absent) are validated only if present.
  const jsonTargets = [];
  const textTargets = [{ path: agentsMd, required: true }];

  if (opts.tools.has('claude')) {
    jsonTargets.push(
      { path: path.join(HOME_DIR, '.claude', 'settings.json'), required: true },
      { path: path.join(HOME_DIR, '.claude.json'), required: false }
    );
    textTargets.push({ path: path.join(HOME_DIR, '.claude', 'CLAUDE.md'), required: true });
  }
  if (opts.tools.has('codex')) {
    jsonTargets.push({ path: path.join(HOME_DIR, '.codex', 'hooks.json'), required: true });
    textTargets.push({ path: path.join(HOME_DIR, '.codex', 'config.toml'), required: true });
  }
  if (opts.tools.has('t3')) {
    jsonTargets.push(
      { path: path.join(HOME_DIR, '.t3', 'userdata', 'settings.json'), required: true },
      { path: path.join(HOME_DIR, '.t3', 'userdata', 'client-settings.json'), required: true },
      { path: path.join(HOME_DIR, '.t3', 'userdata', 'keybindings.json'), required: true }
    );
  }
  if (opts.tools.has('gemini')) {
    jsonTargets.push(
      { path: path.join(HOME_DIR, '.gemini', 'config', 'config.json'), required: true },
      { path: path.join(HOME_DIR, '.gemini', 'config', 'plugins', 'dev-efficiency', 'plugin.json'), required: true },
      { path: path.join(HOME_DIR, '.gemini', 'config', 'plugins', 'dev-efficiency', 'hooks.json'), required: true },
      { path: path.join(HOME_DIR, '.gemini', 'config', 'skills.json'), required: true }
    );
  }
  if (opts.tools.has('opencode')) {
    jsonTargets.push({ path: path.join(HOME_DIR, '.config', 'opencode', 'package.json'), required: true });
    textTargets.push(
      { path: path.join(HOME_DIR, '.config', 'opencode', 'opencode.jsonc'), required: true },
      { path: path.join(HOME_DIR, '.config', 'opencode', 'opencode.agent-system.jsonc'), required: false },
      { path: path.join(HOME_DIR, '.config', 'opencode', 'plugins', 'skill-router.ts'), required: true },
      { path: path.join(HOME_DIR, '.config', 'opencode', 'plugins', 'rtk.ts'), required: true }
    );
  }
  if (opts.tools.has('rtk')) {
    textTargets.push({ path: path.join(HOME_DIR, '.rtk', 'filters.toml'), required: true });
  }

  for (const { path: jf, required } of jsonTargets) {
    if (!fs.existsSync(jf)) {
      if (required) failures.push(`Missing ${jf}`);
      continue;
    }
    const raw = fs.readFileSync(jf, 'utf8');
    try {
      JSON.parse(raw);
    } catch (err) {
      failures.push(`Invalid JSON in ${jf}: ${err.message}`);
    }
    if (/\{\{[A-Z0-9_]+\}\}/.test(raw)) {
      failures.push(`Unresolved template placeholder in ${jf}`);
    }
  }

  for (const { path: tf, required } of textTargets) {
    if (!fs.existsSync(tf)) {
      if (required) failures.push(`Missing ${tf}`);
      continue;
    }
    const raw = fs.readFileSync(tf, 'utf8');
    if (/\{\{[A-Z0-9_]+\}\}/.test(raw)) {
      failures.push(`Unresolved template placeholder in ${tf}`);
    }
  }

  // 6. Informational CLI inventory
  const clis = ['rtk', 'ai-workflow', 'code-review-graph', 'codegraph', 'claude', 'codex', 'opencode', 'ast-grep', 'nlm'];
  const cliStatus = clis.map((c) => `${c}=${findBinary(c) ? 'found' : 'missing'}`).join(', ');
  const activeSummary = opts.skipSkills ? 'skipped' : `${activeCount}/${shippedActive.length}`;
  const claudeSummary = (opts.skipSkills || !opts.tools.has('claude')) ? 'skipped' : `${claudeSkillCount}`;
  const archiveSummary = (opts.skipSkills || opts.skipArchive) ? 'skipped' : `${archiveCount}/${shippedHermes.length}`;
  console.log(`  [INFO] Active skills: ${activeSummary}, Claude linked: ${claudeSummary}, Archived skills: ${archiveSummary}`);
  console.log(`  [INFO] Companion CLIs: ${cliStatus}`);

  if (failures.length) {
    console.error('\nVerification FAILED:');
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log('\nVerification PASSED.');
}

main();
