import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..');
export const INSTALL_SCRIPT = path.join(REPO_ROOT, 'install.mjs');
export const VERIFY_SCRIPT = path.join(REPO_ROOT, 'verify.mjs');
export const SOURCE_ROUTER_SCRIPT = path.join(REPO_ROOT, 'router', 'skill-router.js');

export function toForwardSlash(p) {
  return String(p).replace(/\\/g, '/');
}

/**
 * Creates an isolated temporary root containing a home directory (with spaces by default)
 * and a dedicated temp directory so neither real user settings nor global tmp caches are touched.
 */
export function createIsolatedHome(prefix = 'agent-sys-test-', { withSpaces = true, sharedTmpDir = null } = {}) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const homeDir = path.join(rootDir, withSpaces ? 'home with spaces' : 'home');
  const tmpDir = sharedTmpDir || path.join(rootDir, withSpaces ? 'tmp with spaces' : 'tmp');
  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  const env = {
    ...process.env,
    AGENT_SYSTEM_HOME: homeDir,
    HOME: homeDir,
    USERPROFILE: homeDir,
    TMP: tmpDir,
    TEMP: tmpDir,
    TMPDIR: tmpDir,
  };

  return {
    rootDir,
    homeDir,
    homeFwd: toForwardSlash(homeDir),
    tmpDir,
    env,
    cleanup() {
      fs.rmSync(rootDir, { recursive: true, force: true });
    },
  };
}

export function runNode(scriptPath, args = [], { env, cwd = REPO_ROOT, input = undefined } = {}) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd,
    env,
    input,
    encoding: 'utf8',
    windowsHide: true,
  });
}

export function runRouterJson(routerPath, query, { env, host = 'claude', session = '', cwd = '', extraArgs = [] } = {}) {
  const args = ['--json', '--host', host];
  if (session) args.push('--session', session);
  if (cwd) args.push('--cwd', cwd);
  args.push(...extraArgs, '--query', query);
  const res = runNode(routerPath, args, { env, cwd: cwd || REPO_ROOT });
  assert.equal(res.status, 0, `skill-router failed (${res.status}): ${res.stderr || res.stdout}`);
  const raw = (res.stdout || '').trim();
  assert.ok(raw.length > 0, `expected JSON output from skill-router for query ${JSON.stringify(query)}`);
  return JSON.parse(raw);
}

export function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

export function listSkillDirs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => (d.isDirectory() || d.isSymbolicLink()) && fs.existsSync(path.join(dir, d.name, 'SKILL.md')))
    .map((d) => d.name)
    .sort();
}

export function assertValidJsonNoPlaceholders(filePath) {
  assert.ok(fs.existsSync(filePath), `Expected JSON file to exist: ${filePath}`);
  const raw = fs.readFileSync(filePath, 'utf8');
  assert.doesNotMatch(raw, /\{\{[A-Z0-9_]+\}\}/, `Unresolved template placeholder in ${filePath}`);
  return JSON.parse(raw);
}
