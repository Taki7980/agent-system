import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function read(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

export function syncAntigravity(home) {
  const base = path.join(home, '.gemini', 'config');
  const library = path.join(home, '.agents', 'skills');
  const plugin = path.join(base, 'plugins', 'dev-efficiency');
  const router = path.join(home, '.agents', 'scripts', 'skill-router.js');
  const root = path.join(home, '.t3', 'userdata', 'providers', 'antigravity');
  const configs = [base];
  if (fs.existsSync(root)) {
    for (const dir of fs.readdirSync(root, { withFileTypes: true })) {
      if (dir.isDirectory()) configs.push(path.join(root, dir.name, 'config'));
    }
  }
  const extra = [
    path.join(home, '.codex', 'skills', '.system'),
    path.join(base, 'plugins', 'egm', 'skills'),
    path.join(base, 'plugins', 'egm', 'openai', 'skills'),
  ].filter(p => fs.existsSync(p));
  function collect(dir) {
    if (!fs.existsSync(dir)) return;
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, item.name);
      if (item.isDirectory() && item.name !== '.staging') collect(file);
      if (item.isFile() && item.name === 'SKILL.md') extra.push(file);
    }
  }
  collect(path.join(home, '.claude', 'skills', 'synced'));
  const links = [];
  for (const config of configs) {
    const dest = path.join(config, 'plugins', 'dev-efficiency');
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (config !== base && fs.existsSync(plugin) && !fs.lstatSync(dest, { throwIfNoEntry: false })) {
      fs.symlinkSync(plugin, dest, process.platform === 'win32' ? 'junction' : 'dir');
    }
    const file = path.join(config, 'skills.json');
    const catalog = fs.existsSync(file) ? read(file) : { entries: [] };
    const known = new Set(catalog.entries.map(e => e.path));
    for (const p of extra.sort()) {
      const location = p.split(path.sep).join('/');
      if (!known.has(location)) catalog.entries.push({ path: location });
    }
    if (!fs.existsSync(file) || catalog.entries.length > known.size) {
      fs.writeFileSync(file, JSON.stringify(catalog, null, 2) + '\n');
    }
    const link = path.join(config, 'skills');
    if (!fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) continue;
    const target = path.resolve(config, fs.readlinkSync(link));
    if (target !== library && !(config !== base && target === path.join(base, 'skills') &&
        fs.existsSync(link) && fs.realpathSync(link) === fs.realpathSync(library))) continue;
    links.push({ link, target });
  }
  if (!links.length) return;
  // Validate all profiles before detaching any part of a chained junction.
  for (const config of configs) {
    const cfg = path.join(config, 'config.json');
    const hooks = read(path.join(config, 'plugins', 'dev-efficiency', 'hooks.json'));
    if ((fs.existsSync(cfg) && read(cfg).plugins?.['dev-efficiency']?.enabled === false) ||
        !hooks['skill-router']?.PreInvocation?.some(h => h.command?.includes('skill-router.js') && h.command.includes('--antigravity'))) {
      throw Error('Antigravity router disabled or missing. Kept native skill links.');
    }
  }
  const probe = spawnSync(process.execPath, [router, '--antigravity'], {
    env: { ...process.env, AGENT_SYSTEM_HOME: home }, encoding: 'utf8',
    input: JSON.stringify({ invocationNum: 1, lastUserInput: '/ast-grep' }), timeout: 5000,
  });
  if (probe.status !== 0 || !probe.stdout.includes('/ast-grep/SKILL.md') ||
      !fs.existsSync(path.join(library, 'ast-grep', 'SKILL.md'))) {
    throw Error('Antigravity routing probe failed. Kept native skill links.');
  }
  const backup = path.join(home, '.agents', 'backups', 'antigravity-links-' + Date.now() + '.json');
  fs.mkdirSync(path.dirname(backup), { recursive: true });
  fs.writeFileSync(backup, JSON.stringify(links, null, 2), { flag: 'wx' });
  for (const { link, target } of links.reverse()) {
    if (path.resolve(path.dirname(link), fs.readlinkSync(link)) === target) fs.unlinkSync(link);
  }
  console.log('[antigravity] On-demand routing enabled. Link targets saved in ' + backup);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncAntigravity(process.env.AGENT_SYSTEM_HOME || os.homedir());
}
