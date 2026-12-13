#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const HOME_DIR = path.resolve(process.env.AGENT_SYSTEM_HOME || os.homedir());
const ALL_TOOLS = ['claude', 'codex', 'opencode', 't3', 'gemini', 'rtk'];

function parseArgs(argv) {
  const opts = {
    skipSkills: false,
    skipArchive: false,
    tools: new Set(ALL_TOOLS),
  };
  for (const arg of argv) {
    if (arg === '--skip-skills') opts.skipSkills = true;
    else if (arg === '--skip-archive') opts.skipArchive = true;
    else if (arg.startsWith('--tools=')) {
      const val = arg.slice('--tools='.length).trim();
      if (val !== 'all') {
        opts.tools = new Set(val.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
      }
    }
  }
  return opts;
}

function sha256(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function countSkillDirs(dir) {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    if (fs.existsSync(path.join(dir, e.name, 'SKILL.md'))) n++;
  }
  return n;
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

function main() {
  const opts = parseArgs(process.argv.slice(2));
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

  // 2. Skills & Archive
  let activeCount = 0;
  let claudeSkillCount = 0;
  let archiveCount = 0;
  if (!opts.skipSkills) {
    activeCount = countSkillDirs(path.join(HOME_DIR, '.agents', 'skills'));
    check(activeCount >= 202, `Expected >= 202 active skills in ~/.agents/skills, found ${activeCount}`);
    if (opts.tools.has('claude')) {
      const csDir = path.join(HOME_DIR, '.claude', 'skills');
      if (fs.existsSync(csDir)) {
        for (const e of fs.readdirSync(csDir)) {
          if (fs.existsSync(path.join(csDir, e, 'SKILL.md'))) claudeSkillCount++;
        }
      }
      check(claudeSkillCount > 0, `Expected linked skills in ~/.claude/skills, found ${claudeSkillCount}`);
    }
    if (!opts.skipArchive) {
      const archDir = path.join(HOME_DIR, '.agents', 'skills-archive', 'hermes');
      check(fs.existsSync(path.join(archDir, 'INDEX.md')), 'Missing ~/.agents/skills-archive/hermes/INDEX.md');
      archiveCount = countSkillDirs(archDir);
      check(archiveCount >= 331, `Expected >= 331 archived Hermes skills, found ${archiveCount}`);
    }
  }

  // 3. Skill router v5 self-test & library audit + token-audit --env
  const routerPath = path.join(HOME_DIR, '.agents', 'scripts', 'skill-router.js');
  const shimPath = path.join(HOME_DIR, '.claude', 'hooks', 'skill-router.js');
  check(fs.existsSync(routerPath), `Missing ${routerPath}`);
  check(fs.existsSync(shimPath), `Missing ${shimPath}`);
  const testEnv = { ...process.env, HOME: HOME_DIR, USERPROFILE: HOME_DIR };
  if (fs.existsSync(routerPath) && !opts.skipSkills) {
    for (const flag of ['--test', '--audit']) {
      const r = spawnSync(process.execPath, [routerPath, flag], { encoding: 'utf8', env: testEnv });
      check(r.status === 0, `skill-router.js ${flag} failed: ${r.stderr || r.stdout}`);
      if (r.status === 0) console.log(`  [PASS] ${(r.stdout || '').trim().split(/\r?\n/)[0]}`);
    }
  }
  const tokenAuditPath = path.join(HOME_DIR, '.agents', 'scripts', 'token-audit.js');
  if (fs.existsSync(tokenAuditPath) && !opts.skipSkills) {
    const ta = spawnSync(process.execPath, [tokenAuditPath, '--env'], { encoding: 'utf8', env: testEnv });
    check(ta.status === 0, `token-audit.js --env failed: ${ta.stderr || ta.stdout}`);
    if (ta.status === 0) console.log('  [PASS] token-audit.js --env ok');
  }

  // 4. Memory selftests
  for (const script of ['memory-capture.js', 'memory-guard.js', 'memory-recall.js']) {
    const sp = path.join(HOME_DIR, '.agents', 'memory', script);
    check(fs.existsSync(sp), `Missing ${sp}`);
    if (fs.existsSync(sp)) {
      const r = spawnSync(process.execPath, [sp, '--selftest'], { encoding: 'utf8' });
      check(r.status === 0, `${script} --selftest failed: ${r.stderr || r.stdout}`);
      if (r.status === 0) console.log(`  [PASS] ${script}: ${(r.stdout || '').trim()}`);
    }
  }

  // 5. JSON parsing & unresolved placeholder check across installed configs
  const jsonTargets = [
    path.join(HOME_DIR, '.claude', 'settings.json'),
    path.join(HOME_DIR, '.claude.json'),
    path.join(HOME_DIR, '.codex', 'hooks.json'),
    path.join(HOME_DIR, '.t3', 'userdata', 'settings.json'),
    path.join(HOME_DIR, '.t3', 'userdata', 'client-settings.json'),
    path.join(HOME_DIR, '.t3', 'userdata', 'keybindings.json'),
    path.join(HOME_DIR, '.gemini', 'config', 'config.json'),
    path.join(HOME_DIR, '.gemini', 'config', 'plugins', 'dev-efficiency', 'plugin.json'),
    path.join(HOME_DIR, '.gemini', 'config', 'plugins', 'dev-efficiency', 'hooks.json'),
    path.join(HOME_DIR, '.config', 'opencode', 'package.json'),
  ];
  for (const jf of jsonTargets) {
    if (!fs.existsSync(jf)) continue;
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

  const textTargets = [
    path.join(HOME_DIR, '.codex', 'config.toml'),
    path.join(HOME_DIR, '.config', 'opencode', 'opencode.jsonc'),
    path.join(HOME_DIR, '.config', 'opencode', 'opencode.agent-system.jsonc'),
    path.join(HOME_DIR, '.config', 'opencode', 'plugins', 'skill-router.ts'),
    agentsMd,
    path.join(HOME_DIR, '.claude', 'CLAUDE.md'),
  ];
  for (const tf of textTargets) {
    if (!fs.existsSync(tf)) continue;
    const raw = fs.readFileSync(tf, 'utf8');
    if (/\{\{[A-Z0-9_]+\}\}/.test(raw)) {
      failures.push(`Unresolved template placeholder in ${tf}`);
    }
  }

  // 6. Informational CLI inventory
  const clis = ['rtk', 'ai-workflow', 'code-review-graph', 'codegraph', 'claude', 'codex', 'opencode', 'ast-grep', 'nlm'];
  const cliStatus = clis.map((c) => `${c}=${findBinary(c) ? 'found' : 'missing'}`).join(', ');
  console.log(`  [INFO] Active skills: ${activeCount}, Claude linked: ${claudeSkillCount}, Archived skills: ${archiveCount}`);
  console.log(`  [INFO] Companion CLIs: ${cliStatus}`);

  if (failures.length) {
    console.error('\nVerification FAILED:');
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log('\nVerification PASSED.');
}

main();
