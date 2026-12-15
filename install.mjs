#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOME_DIR = path.resolve(process.env.AGENT_SYSTEM_HOME || os.homedir());
const HOME_FWD = HOME_DIR.replace(/\\/g, '/');

const ALL_TOOLS = ['claude', 'codex', 'opencode', 't3', 'gemini', 'rtk'];

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    skipArchive: false,
    skipSkills: false,
    forceConfigs: false,
    forceRtk: false,
    withAdhd: false,
    withTray: false,
    tools: new Set(ALL_TOOLS),
  };
  for (const arg of argv) {
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--skip-archive') opts.skipArchive = true;
    else if (arg === '--skip-skills') opts.skipSkills = true;
    else if (arg === '--force-configs') opts.forceConfigs = true;
    else if (arg === '--force-rtk') opts.forceRtk = true;
    else if (arg === '--with-adhd') opts.withAdhd = true;
    else if (arg === '--with-tray') opts.withTray = true;
    else if (arg.startsWith('--tools=')) {
      const val = arg.slice('--tools='.length).trim();
      if (val.toLowerCase() !== 'all') {
        opts.tools = new Set(val.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
        if (opts.tools.size === 0) {
          throw new Error(`Empty --tools value. Valid: ${ALL_TOOLS.join(', ')}, all`);
        }
        for (const t of opts.tools) {
          if (!ALL_TOOLS.includes(t)) {
            throw new Error(`Unknown tool "${t}" in --tools. Valid: ${ALL_TOOLS.join(', ')}`);
          }
        }
      }
    } else if (arg === '--help' || arg === '-h') {
      console.log(`Usage: node install.mjs [options]
  --dry-run         Log planned changes without writing files
  --skip-archive    Skip copying the 334 archived Hermes skills
  --skip-skills     Skip copying skills (rules, router, hooks, profiles, configs only)
  --tools=...       Comma-separated subset of: ${ALL_TOOLS.join(',')} (default: all)
  --force-configs   Overwrite existing tool configs instead of merging (backups saved)
  --force-rtk       Install RTK PreToolUse hooks even if rtk is not currently on PATH
  --with-adhd       Add SessionStart adhd-activate.js hook to Claude Code settings
  --with-tray       On Windows, install T3CodeTray.ps1 and T3CodeTray.vbs to ~/bin`);
      process.exit(0);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return opts;
}

const BACKUP_STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const BACKUP_DIR = path.join(HOME_DIR, '.agents', 'backups', `pre-agent-system-${BACKUP_STAMP}`);

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function ensureDir(dir, dryRun) {
  if (!dryRun) fs.mkdirSync(dir, { recursive: true });
}

function backupFile(targetPath, dryRun) {
  try {
    const st = fs.lstatSync(targetPath);
    if (!st.isFile()) return;
  } catch {
    return;
  }
  const rel = path.relative(HOME_DIR, targetPath).replace(/^\.\.[/\\]/, '');
  const backupPath = path.join(BACKUP_DIR, rel);
  if (dryRun) {
    console.log(`[dry-run] backup ${targetPath} -> ${backupPath}`);
    return;
  }
  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  fs.copyFileSync(targetPath, backupPath);
}

function writeTextFile(targetPath, content, { dryRun, backup = true } = {}) {
  const newBuf = Buffer.from(content, 'utf8');
  if (fs.existsSync(targetPath)) {
    try {
      const st = fs.lstatSync(targetPath);
      if (st.isFile() && sha256(fs.readFileSync(targetPath)) === sha256(newBuf)) {
        return false; // already identical
      }
      if (backup) backupFile(targetPath, dryRun);
    } catch {}
  }
  if (dryRun) {
    console.log(`[dry-run] write ${targetPath}`);
    return true;
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, newBuf);
  return true;
}

function copyFileSafe(src, dst, opts) {
  return writeTextFile(dst, fs.readFileSync(src, 'utf8'), opts);
}

function copyDirAdditive(srcDir, dstDir, { dryRun, backup = false } = {}) {
  let copied = 0;
  function walk(s, d) {
    ensureDir(d, dryRun);
    for (const entry of fs.readdirSync(s, { withFileTypes: true })) {
      const sp = path.join(s, entry.name);
      const dp = path.join(d, entry.name);
      if (entry.isDirectory()) {
        walk(sp, dp);
      } else if (entry.isFile()) {
        const buf = fs.readFileSync(sp);
        let same = false;
        if (fs.existsSync(dp)) {
          try {
            if (fs.lstatSync(dp).isFile() && sha256(fs.readFileSync(dp)) === sha256(buf)) same = true;
          } catch {}
        }
        if (same) continue;
        if (backup && fs.existsSync(dp)) backupFile(dp, dryRun);
        if (!dryRun) {
          fs.mkdirSync(path.dirname(dp), { recursive: true });
          fs.copyFileSync(sp, dp);
        }
        copied++;
      }
    }
  }
  walk(srcDir, dstDir);
  return copied;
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
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch {}
    }
  }
  return null;
}

function resolveAiWorkflowCmd() {
  const localTarget = path.join(HOME_DIR, '.local', 'bin', process.platform === 'win32' ? 'ai-workflow.exe' : 'ai-workflow');
  if (fs.existsSync(localTarget)) return localTarget.replace(/\\/g, '/');
  const found = findBinary('ai-workflow');
  if (found && found.toLowerCase().endsWith('.exe')) return found.replace(/\\/g, '/');
  return 'ai-workflow';
}

function expandTemplate(text, vars) {
  return text
    .replaceAll('{{HOME}}', vars.HOME)
    .replaceAll('{{HOME_NATIVE}}', vars.HOME_NATIVE)
    .replaceAll('{{AGENTS_SKILLS_NATIVE}}', vars.AGENTS_SKILLS_NATIVE)
    .replaceAll('{{SEP}}', vars.SEP)
    .replaceAll('{{AI_WORKFLOW_BIN}}', vars.AI_WORKFLOW_BIN);
}

function readJsonSafe(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    throw new Error(`Invalid JSON in existing ${filePath}: ${err.message}`);
  }
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function deepMergeObjects(existing, incoming) {
  const out = { ...(isPlainObject(existing) ? existing : {}) };
  for (const [k, v] of Object.entries(incoming || {})) {
    if (isPlainObject(v) && isPlainObject(out[k])) {
      out[k] = deepMergeObjects(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function unionStrings(existingArr, incomingArr) {
  const seen = new Set(Array.isArray(existingArr) ? existingArr : []);
  const out = Array.isArray(existingArr) ? [...existingArr] : [];
  for (const item of incomingArr || []) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function mergeHookGroups(existingGroups, incomingGroups) {
  const out = Array.isArray(existingGroups) ? JSON.parse(JSON.stringify(existingGroups)) : [];
  const existingKeys = new Set();
  for (const g of out) {
    const matcher = g?.matcher || '';
    for (const h of g?.hooks || []) {
      existingKeys.add(`${matcher}::${h?.command || ''}::${h?.if || ''}`);
    }
  }
  for (const g of incomingGroups || []) {
    const matcher = g?.matcher || '';
    const newHooks = [];
    for (const h of g?.hooks || []) {
      const key = `${matcher}::${h?.command || ''}::${h?.if || ''}`;
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        newHooks.push(h);
      }
    }
    if (!newHooks.length) continue;
    const matchTarget = out.find((x) => (x?.matcher || '') === matcher);
    if (matchTarget && Array.isArray(matchTarget.hooks)) {
      matchTarget.hooks.push(...newHooks);
    } else {
      out.push({ ...(matcher ? { matcher } : {}), hooks: newHooks });
    }
  }
  return out;
}

function linkRulesTarget(srcRules, dstRules, dryRun) {
  const sameContent = fs.existsSync(dstRules) &&
    sha256(fs.readFileSync(srcRules)) === sha256(fs.readFileSync(dstRules));
  if (sameContent) {
    // Check if already hardlinked (same inode/dev when supported)
    try {
      const s1 = fs.statSync(srcRules);
      const s2 = fs.statSync(dstRules);
      if (s1.ino && s2.ino && s1.ino === s2.ino && s1.dev === s2.dev) return 'unchanged';
    } catch {}
  }
  if (fs.existsSync(dstRules)) {
    const sSrc = fs.statSync(srcRules);
    const sDst = fs.statSync(dstRules);
    if (!sameContent && sDst.mtimeMs > sSrc.mtimeMs) {
      backupFile(dstRules, dryRun);
    }
    if (!dryRun) fs.rmSync(dstRules, { force: true });
  }
  if (dryRun) {
    console.log(`[dry-run] hardlink ${srcRules} -> ${dstRules}`);
    return 'linked';
  }
  fs.mkdirSync(path.dirname(dstRules), { recursive: true });
  try {
    fs.linkSync(srcRules, dstRules);
    return 'hardlinked';
  } catch {
    try {
      fs.symlinkSync(srcRules, dstRules, 'file');
      return 'symlinked';
    } catch {
      fs.copyFileSync(srcRules, dstRules);
      return 'copied';
    }
  }
}

function collectNativeClaudePluginSkills() {
  const roots = [path.join(HOME_DIR, '.claude', 'skills', 'synced')];
  const claudeSettingsPath = path.join(HOME_DIR, '.claude', 'settings.json');
  let enabledPluginIds = null;
  if (fs.existsSync(claudeSettingsPath)) {
    try {
      const enabledMap = JSON.parse(fs.readFileSync(claudeSettingsPath, 'utf8')).enabledPlugins;
      if (enabledMap && typeof enabledMap === 'object') {
        enabledPluginIds = new Set(Object.entries(enabledMap).filter(([, v]) => v === true).map(([k]) => k));
      }
    } catch {}
  }
  const pluginsFile = path.join(HOME_DIR, '.claude', 'plugins', 'installed_plugins.json');
  if (fs.existsSync(pluginsFile)) {
    try {
      const data = JSON.parse(fs.readFileSync(pluginsFile, 'utf8'));
      for (const [pluginId, entryList] of Object.entries(data.plugins || {})) {
        if (enabledPluginIds !== null && !enabledPluginIds.has(pluginId)) continue;
        const arr = Array.isArray(entryList) ? entryList : [entryList];
        for (const e of arr) {
          if (e?.installPath) roots.push(e.installPath);
        }
      }
    } catch {}
  }
  const names = new Set();
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.staging') continue;
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.isFile() && entry.name === 'SKILL.md') {
        const head = fs.readFileSync(p, 'utf8').slice(0, 2048);
        const m = head.match(/^name:\s*["']?([^"'\s]+)/m);
        names.add(m ? m[1] : path.basename(path.dirname(p)));
      }
    }
  }
  roots.forEach(walk);
  return names;
}

function linkSkillsToClaude(dryRun, skipSkills) {
  const srcSkills = path.join(HOME_DIR, '.agents', 'skills');
  const claudeSkills = path.join(HOME_DIR, '.claude', 'skills');
  ensureDir(claudeSkills, dryRun);
  const native = collectNativeClaudePluginSkills();
  let unlinked = 0;
  if (fs.existsSync(claudeSkills)) {
    for (const entry of fs.readdirSync(claudeSkills, { withFileTypes: true })) {
      const linkPath = path.join(claudeSkills, entry.name);
      let st;
      try { st = fs.lstatSync(linkPath); } catch { continue; }
      if (!st.isSymbolicLink()) continue;
      let target = '';
      try { target = fs.readlinkSync(linkPath); } catch { continue; }
      const resolvedTarget = path.resolve(path.dirname(linkPath), target);
      if (resolvedTarget.startsWith(srcSkills)) {
        if (!fs.existsSync(resolvedTarget) || native.has(entry.name)) {
          if (!dryRun) fs.rmSync(linkPath, { recursive: true, force: true });
          unlinked++;
        }
      }
    }
  }

  let linked = 0;
  const skipped = [];
  const sourceBase = fs.existsSync(srcSkills) ? srcSkills : (dryRun && !skipSkills ? path.join(REPO_ROOT, 'skills') : null);
  if (!sourceBase || !fs.existsSync(sourceBase)) {
    return { linked: 0, unlinked, skipped };
  }
  for (const entry of fs.readdirSync(sourceBase, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (!fs.existsSync(path.join(sourceBase, entry.name, 'SKILL.md'))) continue;
    if (native.has(entry.name)) {
      skipped.push(entry.name);
      continue;
    }
    const linkPath = path.join(claudeSkills, entry.name);
    if (fs.existsSync(linkPath)) continue;
    const targetPath = path.join(srcSkills, entry.name);
    if (dryRun) {
      linked++;
      continue;
    }
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    fs.symlinkSync(targetPath, linkPath, linkType);
    linked++;
  }
  return { linked, unlinked, skipped };
}

function mergeCodexToml(existingText, templateText) {
  let out = existingText.trimEnd() + '\n';
  const lines = templateText.split(/\r?\n/);
  // Parse template into top-level lines + named blocks ([section] or [[array]])
  const topLines = [];
  const blocks = [];
  let cur = null;
  for (const line of lines) {
    const sec = line.match(/^(\[\[?[^\]]+\]?\])\s*$/);
    if (sec) {
      if (cur) blocks.push(cur);
      cur = { header: sec[1], lines: [line] };
    } else if (cur) {
      cur.lines.push(line);
    } else if (line.trim() && !line.trim().startsWith('#')) {
      topLines.push(line);
    }
  }
  if (cur) blocks.push(cur);

  // Add missing top-level keys before the first section header
  const firstHeaderIdx = out.search(/^\[/m);
  const headText = firstHeaderIdx >= 0 ? out.slice(0, firstHeaderIdx) : out;
  const tailText = firstHeaderIdx >= 0 ? out.slice(firstHeaderIdx) : '';
  const missingTop = [];
  for (const tl of topLines) {
    const key = tl.split('=')[0].trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`^${key}\\s*=`, 'm').test(headText)) {
      missingTop.push(tl);
    }
  }
  if (missingTop.length) {
    const cleanHead = headText.trimEnd();
    out = (cleanHead ? cleanHead + '\n' : '') + missingTop.join('\n') + '\n\n' + tailText;
  }

  const existingHeaders = new Set();
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^(\[\[?[^\]]+\]?\])\s*(?:#.*)?$/);
    if (m) existingHeaders.add(m[1].replace(/"/g, '').trim());
  }

  for (const b of blocks) {
    const text = b.lines.join('\n').trim();
    if (b.header === '[[skills.config]]') {
      const pathLine = b.lines.find((l) => l.trim().startsWith('path'));
      if (pathLine) {
        const m = pathLine.match(/path\s*=\s*['"]([^'"]+)['"]/);
        if (m && out.includes(m[1])) continue;
      }
      out += '\n' + text + '\n';
    } else {
      const norm = b.header.replace(/"/g, '').trim();
      if (!existingHeaders.has(norm)) {
        existingHeaders.add(norm);
        out += '\n' + text + '\n';
      }
    }
  }
  return out.replace(/\n{3,}/g, '\n\n');
}

function filterCodexTomlMcp(tomlText, omittedSections) {
  if (!omittedSections.size) return tomlText;
  const nl = tomlText.includes('\r\n') ? '\r\n' : '\n';
  const lines = tomlText.split(/\r?\n/);
  const out = [];
  let skipping = false;
  for (const line of lines) {
    const sec = line.match(/^\[([^\]]+)\]\s*(?:#.*)?$/);
    if (sec) {
      skipping = omittedSections.has(sec[1].replace(/"/g, '').trim());
    }
    if (!skipping) out.push(line);
  }
  return out.join(nl).replace(/(\r?\n){3,}/g, nl + nl).trimEnd() + nl;
}

function parseJsonc(text) {
  const stripped = text.replace(/("(?:\\.|[^"\\])*")|\/\/.*$|\/\*[\s\S]*?\*\//gm, (m, str) => str || '');
  return JSON.parse(stripped);
}

function stripCodexManagedSkills(tomlText) {
  const re = /(?:\r?\n)*# BEGIN MANAGED SKILLS[\s\S]*?# END MANAGED SKILLS(?:\r?\n)*/;
  if (!re.test(tomlText)) return tomlText;
  const nl = tomlText.includes('\r\n') ? '\r\n' : '\n';
  return tomlText.replace(re, nl + nl).trimEnd() + nl;
}

function ensureDirLink(linkPath, targetPath, dryRun) {
  const normTarget = path.resolve(targetPath);
  if (fs.existsSync(linkPath)) {
    try {
      const st = fs.lstatSync(linkPath);
      if (st.isSymbolicLink()) {
        const cur = path.resolve(path.dirname(linkPath), fs.readlinkSync(linkPath));
        if (cur === normTarget) return false;
      }
    } catch {}
    if (dryRun) {
      console.log(`[dry-run] relink ${linkPath} -> ${targetPath}`);
      return true;
    }
    fs.rmSync(linkPath, { recursive: true, force: true });
  } else if (dryRun) {
    console.log(`[dry-run] link ${linkPath} -> ${targetPath}`);
    return true;
  }
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  fs.symlinkSync(targetPath, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
  return true;
}

function syncAntigravitySkills(dryRun) {
  const srcSkills = path.join(HOME_DIR, '.agents', 'skills');
  const geminiConfigDir = path.join(HOME_DIR, '.gemini', 'config');
  const geminiSkillsLink = path.join(geminiConfigDir, 'skills');
  ensureDir(geminiConfigDir, dryRun);
  ensureDirLink(geminiSkillsLink, srcSkills, dryRun);

  const extraSkillRoots = [
    path.join(srcSkills, 'build-report', 'report-to-google-doc', 'SKILL.md'),
    path.join(srcSkills, 'build-report', 'report-to-google-slides', 'SKILL.md'),
    path.join(srcSkills, 'build-report', 'report-to-pdf', 'SKILL.md'),
    path.join(HOME_DIR, '.codex', 'skills', '.system'),
    path.join(geminiConfigDir, 'plugins', 'egm', 'skills'),
    path.join(geminiConfigDir, 'plugins', 'egm', 'openai', 'skills'),
  ];
  const entries = [];
  for (const p of extraSkillRoots) {
    if (fs.existsSync(p)) entries.push({ path: p.replace(/\\/g, '/') });
  }
  const syncedRoot = path.join(HOME_DIR, '.claude', 'skills', 'synced');
  if (fs.existsSync(syncedRoot)) {
    const found = [];
    (function walk(dir) {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === '.staging') continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (e.isFile() && e.name === 'SKILL.md') found.push(full);
      }
    })(syncedRoot);
    found.sort();
    for (const f of found) entries.push({ path: f.replace(/\\/g, '/') });
  }
  const skillsJsonContent = JSON.stringify({ entries }, null, 2) + '\n';
  writeTextFile(path.join(geminiConfigDir, 'skills.json'), skillsJsonContent, { dryRun, backup: false });

  const t3AgRoot = path.join(HOME_DIR, '.t3', 'userdata', 'providers', 'antigravity');
  if (fs.existsSync(t3AgRoot)) {
    const devEffSrc = path.join(geminiConfigDir, 'plugins', 'dev-efficiency');
    for (const prof of fs.readdirSync(t3AgRoot, { withFileTypes: true })) {
      if (!prof.isDirectory()) continue;
      const profCfg = path.join(t3AgRoot, prof.name, 'config');
      ensureDir(profCfg, dryRun);
      ensureDirLink(path.join(profCfg, 'skills'), geminiSkillsLink, dryRun);
      writeTextFile(path.join(profCfg, 'skills.json'), skillsJsonContent, { dryRun, backup: false });
      if (fs.existsSync(devEffSrc)) {
        ensureDirLink(path.join(profCfg, 'plugins', 'dev-efficiency'), devEffSrc, dryRun);
      }
    }
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const warnings = [];
  const hasRtk = Boolean(findBinary('rtk'));
  const hasCodegraph = Boolean(findBinary('codegraph'));
  const hasCrg = Boolean(findBinary('code-review-graph'));
  const aiWorkflowBin = resolveAiWorkflowCmd();
  const hasAiWorkflow = aiWorkflowBin !== 'ai-workflow' || Boolean(findBinary('ai-workflow'));

  const vars = {
    HOME: HOME_FWD,
    HOME_NATIVE: HOME_DIR,
    AGENTS_SKILLS_NATIVE: path.join(HOME_DIR, '.agents', 'skills'),
    SEP: path.sep,
    AI_WORKFLOW_BIN: aiWorkflowBin,
  };

  console.log(`Installing agent-system into: ${HOME_DIR}${opts.dryRun ? ' (DRY RUN)' : ''}`);

  // 1. Rules
  const agentsDir = path.join(HOME_DIR, '.agents');
  ensureDir(agentsDir, opts.dryRun);
  const rulesSrc = path.join(REPO_ROOT, 'rules', 'AGENTS.md');
  const rulesDst = path.join(agentsDir, 'AGENTS.md');
  copyFileSafe(rulesSrc, rulesDst, { dryRun: opts.dryRun });

  const prefsDst = path.join(agentsDir, 'preferences.md');
  if (!fs.existsSync(prefsDst) || opts.forceConfigs) {
    copyFileSafe(path.join(REPO_ROOT, 'rules', 'preferences.md'), prefsDst, { dryRun: opts.dryRun });
  }

  if (opts.tools.has('claude')) {
    copyFileSafe(path.join(REPO_ROOT, 'rules', 'CLAUDE.md'), path.join(HOME_DIR, '.claude', 'CLAUDE.md'), { dryRun: opts.dryRun });
  }
  if (opts.tools.has('codex')) {
    linkRulesTarget(opts.dryRun && !fs.existsSync(rulesDst) ? rulesSrc : rulesDst, path.join(HOME_DIR, '.codex', 'AGENTS.md'), opts.dryRun);
  }
  if (opts.tools.has('opencode')) {
    linkRulesTarget(opts.dryRun && !fs.existsSync(rulesDst) ? rulesSrc : rulesDst, path.join(HOME_DIR, '.config', 'opencode', 'AGENTS.md'), opts.dryRun);
  }

  if (opts.tools.has('gemini')) {
    linkRulesTarget(opts.dryRun && !fs.existsSync(rulesDst) ? rulesSrc : rulesDst, path.join(HOME_DIR, '.gemini', 'config', 'plugins', 'dev-efficiency', 'rules', 'AGENTS.md'), opts.dryRun);
  }

  // 2. Skills + Archive
  let activeFilesCopied = 0;
  let archiveFilesCopied = 0;
  if (!opts.skipSkills) {
    activeFilesCopied = copyDirAdditive(path.join(REPO_ROOT, 'skills'), path.join(agentsDir, 'skills'), { dryRun: opts.dryRun, backup: true });
    if (!opts.skipArchive) {
      archiveFilesCopied = copyDirAdditive(path.join(REPO_ROOT, 'skills-archive', 'hermes'), path.join(agentsDir, 'skills-archive', 'hermes'), { dryRun: opts.dryRun, backup: true });
    }
  }

  // 3. Router v5, Claude Shim, Hooks, Memory, Scripts, Profiles, Shared-context dir
  copyFileSafe(path.join(REPO_ROOT, 'router', 'skill-router.js'), path.join(agentsDir, 'scripts', 'skill-router.js'), { dryRun: opts.dryRun });

  if (opts.tools.has('claude')) {
    for (const f of fs.readdirSync(path.join(REPO_ROOT, 'hooks', 'claude'))) {
      copyFileSafe(path.join(REPO_ROOT, 'hooks', 'claude', f), path.join(HOME_DIR, '.claude', 'hooks', f), { dryRun: opts.dryRun });
    }
  }
  if (opts.tools.has('opencode')) {
    for (const f of fs.readdirSync(path.join(REPO_ROOT, 'hooks', 'opencode'))) {
      copyFileSafe(path.join(REPO_ROOT, 'hooks', 'opencode', f), path.join(HOME_DIR, '.config', 'opencode', 'plugins', f), { dryRun: opts.dryRun });
    }
  }

  copyDirAdditive(path.join(REPO_ROOT, 'memory'), path.join(agentsDir, 'memory'), { dryRun: opts.dryRun, backup: true });
  copyDirAdditive(path.join(REPO_ROOT, 'scripts'), path.join(agentsDir, 'scripts'), { dryRun: opts.dryRun, backup: true });
  copyFileSafe(path.join(REPO_ROOT, 'scripts', 'link-agents.ps1'), path.join(agentsDir, 'link-agents.ps1'), { dryRun: opts.dryRun });
  const linkShDst = path.join(agentsDir, 'link-agents.sh');
  copyFileSafe(path.join(REPO_ROOT, 'scripts', 'link-agents.sh'), linkShDst, { dryRun: opts.dryRun });
  if (!opts.dryRun && process.platform !== 'win32' && fs.existsSync(linkShDst)) {
    fs.chmodSync(linkShDst, 0o755);
  }
  copyDirAdditive(path.join(REPO_ROOT, 'profiles'), path.join(agentsDir, 'profiles'), { dryRun: opts.dryRun, backup: true });
  ensureDir(path.join(agentsDir, 'shared-context'), opts.dryRun);

  // 4. Link active skills into ~/.claude/skills
  let linkStats = { linked: 0, unlinked: 0, skipped: [] };
  if (opts.tools.has('claude')) {
    linkStats = linkSkillsToClaude(opts.dryRun, opts.skipSkills);
  }

  // 5. Tool Configs
  if (!hasRtk && !opts.forceRtk && (opts.tools.has('claude') || opts.tools.has('codex'))) {
    warnings.push('rtk binary not found: RTK PreToolUse hooks were omitted (pass --force-rtk or install rtk and re-run install.mjs). Install: winget install rtk-ai.rtk | brew install rtk-ai/tap/rtk');
  }

  if (opts.tools.has('claude')) {
    const tmpl = JSON.parse(expandTemplate(fs.readFileSync(path.join(REPO_ROOT, 'configs', 'claude', 'settings.json'), 'utf8'), vars));
    if (!hasRtk && !opts.forceRtk && tmpl.hooks?.PreToolUse) {
      tmpl.hooks.PreToolUse = tmpl.hooks.PreToolUse
        .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !String(h.command || '').startsWith('rtk ')) }))
        .filter((g) => g.hooks.length > 0);
      if (tmpl.hooks.PreToolUse.length === 0) delete tmpl.hooks.PreToolUse;
    }
    if (opts.withAdhd) {
      tmpl.hooks = tmpl.hooks || {};
      tmpl.hooks.SessionStart = tmpl.hooks.SessionStart || [];
      tmpl.hooks.SessionStart.push({
        hooks: [{ type: 'command', command: `node "${HOME_FWD}/.claude/hooks/adhd-activate.js"` }],
      });
    }

    const claudeSettingsPath = path.join(HOME_DIR, '.claude', 'settings.json');
    let mergedSettings = tmpl;
    if (!opts.forceConfigs && fs.existsSync(claudeSettingsPath)) {
      const existing = readJsonSafe(claudeSettingsPath);
      mergedSettings = { ...existing, ...tmpl };
      for (const objKey of ['env', 'skillOverrides', 'enabledPlugins', 'extraKnownMarketplaces', 'modelSettings']) {
        mergedSettings[objKey] = deepMergeObjects(existing[objKey], tmpl[objKey]);
      }
      if (existing.permissions || tmpl.permissions) {
        mergedSettings.permissions = {
          allow: unionStrings(existing.permissions?.allow, tmpl.permissions?.allow),
          deny: unionStrings(existing.permissions?.deny, tmpl.permissions?.deny),
          ask: unionStrings(existing.permissions?.ask, tmpl.permissions?.ask),
        };
      }
      if (existing.deniedMcpServers || tmpl.deniedMcpServers) {
        const seen = new Set((existing.deniedMcpServers || []).map((x) => x.serverName));
        mergedSettings.deniedMcpServers = [
          ...(existing.deniedMcpServers || []),
          ...(tmpl.deniedMcpServers || []).filter((x) => !seen.has(x.serverName)),
        ];
      }
      mergedSettings.hooks = {};
      const hookEvents = new Set([...Object.keys(existing.hooks || {}), ...Object.keys(tmpl.hooks || {})]);
      for (const ev of hookEvents) {
        mergedSettings.hooks[ev] = mergeHookGroups(existing.hooks?.[ev], tmpl.hooks?.[ev]);
      }
    }
    const skillsSrcDir = path.join(agentsDir, 'skills');
    const overrideBase = fs.existsSync(skillsSrcDir) ? skillsSrcDir : (!opts.skipSkills && opts.dryRun ? path.join(REPO_ROOT, 'skills') : null);
    if (!opts.skipSkills && overrideBase && fs.existsSync(overrideBase)) {
      mergedSettings.skillOverrides = mergedSettings.skillOverrides || {};
      for (const entry of fs.readdirSync(overrideBase, { withFileTypes: true })) {
        if (entry.isDirectory() && fs.existsSync(path.join(overrideBase, entry.name, 'SKILL.md'))) {
          mergedSettings.skillOverrides[entry.name] = 'user-invocable-only';
        }
      }
    }
    writeTextFile(claudeSettingsPath, JSON.stringify(mergedSettings, null, 2) + '\n', { dryRun: opts.dryRun });

    // Merge MCP servers into ~/.claude.json without touching auth/project keys
    const mcpTmpl = JSON.parse(expandTemplate(fs.readFileSync(path.join(REPO_ROOT, 'configs', 'claude', 'mcp-servers.json'), 'utf8'), vars));
    const filteredMcp = {};
    if (hasCodegraph || opts.forceConfigs) filteredMcp.codegraph = mcpTmpl.mcpServers.codegraph;
    else warnings.push('codegraph binary not found: skipped registering codegraph MCP in ~/.claude.json (install via `npm i -g @colbymchenry/codegraph` then re-run).');

    if (hasAiWorkflow || opts.forceConfigs) filteredMcp['shared-context'] = mcpTmpl.mcpServers['shared-context'];
    else warnings.push('ai-workflow binary not found: skipped registering shared-context MCP in ~/.claude.json (install Taki7980/Ai-workflow-V3 then re-run).');

    if (Object.keys(filteredMcp).length > 0) {
      const claudeJsonPath = path.join(HOME_DIR, '.claude.json');
      const existingClaudeJson = readJsonSafe(claudeJsonPath, {});
      existingClaudeJson.mcpServers = {
        ...(existingClaudeJson.mcpServers || {}),
        ...filteredMcp,
      };
      writeTextFile(claudeJsonPath, JSON.stringify(existingClaudeJson, null, 2) + '\n', { dryRun: opts.dryRun });
    }
  }

  if (opts.tools.has('codex')) {
    const codexHooksTmpl = JSON.parse(expandTemplate(fs.readFileSync(path.join(REPO_ROOT, 'configs', 'codex', 'hooks.json'), 'utf8'), vars));
    if (!hasRtk && !opts.forceRtk && codexHooksTmpl.hooks?.PreToolUse) {
      codexHooksTmpl.hooks.PreToolUse = codexHooksTmpl.hooks.PreToolUse
        .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !String(h.command || '').startsWith('rtk ')) }))
        .filter((g) => g.hooks.length > 0);
      if (codexHooksTmpl.hooks.PreToolUse.length === 0) delete codexHooksTmpl.hooks.PreToolUse;
    }
    const codexHooksPath = path.join(HOME_DIR, '.codex', 'hooks.json');
    let mergedCodexHooks = codexHooksTmpl;
    if (!opts.forceConfigs && fs.existsSync(codexHooksPath)) {
      const existing = readJsonSafe(codexHooksPath);
      for (const group of existing.hooks?.UserPromptSubmit || []) {
        for (const hook of group.hooks || []) {
          if (hook.command === `node "${HOME_FWD}/.claude/hooks/skill-router.js"`) {
            hook.command = codexHooksTmpl.hooks.UserPromptSubmit[0].hooks[0].command;
          }
        }
      }
      mergedCodexHooks = { ...existing, hooks: {} };
      const hookEvents = new Set([...Object.keys(existing.hooks || {}), ...Object.keys(codexHooksTmpl.hooks || {})]);
      for (const ev of hookEvents) {
        mergedCodexHooks.hooks[ev] = mergeHookGroups(existing.hooks?.[ev], codexHooksTmpl.hooks?.[ev]);
      }
    }
    writeTextFile(codexHooksPath, JSON.stringify(mergedCodexHooks, null, 2) + '\n', { dryRun: opts.dryRun });

    const rawCodexTomlTmpl = expandTemplate(fs.readFileSync(path.join(REPO_ROOT, 'configs', 'codex', 'config.toml'), 'utf8'), vars);
    const omittedCodexMcp = new Set();
    if (!hasAiWorkflow && !opts.forceConfigs) {
      omittedCodexMcp.add('mcp_servers.shared-context');
      warnings.push('ai-workflow binary not found: skipped registering shared-context MCP in ~/.codex/config.toml (install Taki7980/Ai-workflow-V3 then re-run).');
    }
    if (!hasCodegraph && !opts.forceConfigs) {
      omittedCodexMcp.add('mcp_servers.codegraph');
      warnings.push('codegraph binary not found: skipped registering codegraph MCP in ~/.codex/config.toml (install via `npm i -g @colbymchenry/codegraph` then re-run).');
    }
    const codexTomlTmpl = filterCodexTomlMcp(rawCodexTomlTmpl, omittedCodexMcp);
    const codexTomlPath = path.join(HOME_DIR, '.codex', 'config.toml');
    let finalToml = !opts.forceConfigs && fs.existsSync(codexTomlPath)
      ? mergeCodexToml(fs.readFileSync(codexTomlPath, 'utf8'), codexTomlTmpl)
      : codexTomlTmpl;
    finalToml = stripCodexManagedSkills(finalToml);
    writeTextFile(codexTomlPath, finalToml, { dryRun: opts.dryRun });
  }

  if (opts.tools.has('opencode')) {
    const ocDir = path.join(HOME_DIR, '.config', 'opencode');
    const pkgDst = path.join(ocDir, 'package.json');
    if (!fs.existsSync(pkgDst) || opts.forceConfigs) {
      copyFileSafe(path.join(REPO_ROOT, 'configs', 'opencode', 'package.json'), pkgDst, { dryRun: opts.dryRun });
    }
    let ocConfContent = expandTemplate(fs.readFileSync(path.join(REPO_ROOT, 'configs', 'opencode', 'opencode.jsonc'), 'utf8'), vars);
    if (!opts.forceConfigs && (!hasAiWorkflow || !hasCodegraph)) {
      const ocObj = parseJsonc(ocConfContent);
      if (!hasAiWorkflow) {
        if (ocObj.mcp) delete ocObj.mcp['shared-context'];
        warnings.push('ai-workflow binary not found: skipped registering shared-context MCP in ~/.config/opencode/opencode.jsonc (install Taki7980/Ai-workflow-V3 then re-run).');
      }
      if (!hasCodegraph) {
        if (ocObj.mcp) delete ocObj.mcp.codegraph;
        warnings.push('codegraph binary not found: skipped registering codegraph MCP in ~/.config/opencode/opencode.jsonc (install via `npm i -g @colbymchenry/codegraph` then re-run).');
      }
      if (ocObj.mcp && Object.keys(ocObj.mcp).length === 0) {
        delete ocObj.mcp;
      }
      ocConfContent = JSON.stringify(ocObj, null, 2) + '\n';
    }
    const ocConfDst = path.join(ocDir, 'opencode.jsonc');
    if (!fs.existsSync(ocConfDst) || opts.forceConfigs) {
      writeTextFile(ocConfDst, ocConfContent, { dryRun: opts.dryRun });
    } else if (fs.readFileSync(ocConfDst, 'utf8') !== ocConfContent) {
      const sidecarDst = path.join(ocDir, 'opencode.agent-system.jsonc');
      writeTextFile(sidecarDst, ocConfContent, { dryRun: opts.dryRun, backup: false });
      warnings.push(`Existing ${ocConfDst} kept untouched; portable config written to ${sidecarDst} (merge or pass --force-configs).`);
    }
    if (!fs.existsSync(path.join(ocDir, 'node_modules'))) {
      warnings.push(`Run "cd ${ocDir} && npm install" so OpenCode's rtk.ts plugin can load @opencode-ai/plugin.`);
    }
  }

  if (opts.tools.has('t3')) {
    const t3Dir = path.join(HOME_DIR, '.t3', 'userdata');
    const t3SettingsTmpl = readJsonSafe(path.join(REPO_ROOT, 'configs', 't3-code', 'settings.json'));
    const t3SettingsDst = path.join(t3Dir, 'settings.json');
    let mergedT3Settings = t3SettingsTmpl;
    if (!opts.forceConfigs && fs.existsSync(t3SettingsDst)) {
      const existing = readJsonSafe(t3SettingsDst);
      mergedT3Settings = deepMergeObjects(existing, t3SettingsTmpl);
    }
    writeTextFile(t3SettingsDst, JSON.stringify(mergedT3Settings, null, 2) + '\n', { dryRun: opts.dryRun });

    const t3ClientTmpl = readJsonSafe(path.join(REPO_ROOT, 'configs', 't3-code', 'client-settings.json'));
    const t3ClientDst = path.join(t3Dir, 'client-settings.json');
    let mergedT3Client = t3ClientTmpl;
    if (!opts.forceConfigs && fs.existsSync(t3ClientDst)) {
      const existing = readJsonSafe(t3ClientDst);
      mergedT3Client = deepMergeObjects(existing, t3ClientTmpl);
      if (Array.isArray(existing.voiceMicrophones) && existing.voiceMicrophones.length) mergedT3Client.voiceMicrophones = existing.voiceMicrophones;
      if (typeof existing.voiceMicrophone === 'string' && existing.voiceMicrophone) mergedT3Client.voiceMicrophone = existing.voiceMicrophone;
      if (Array.isArray(existing.favorites) && existing.favorites.length) mergedT3Client.favorites = existing.favorites;
    }
    writeTextFile(t3ClientDst, JSON.stringify(mergedT3Client, null, 2) + '\n', { dryRun: opts.dryRun });

    copyFileSafe(path.join(REPO_ROOT, 'configs', 't3-code', 'keybindings.json'), path.join(t3Dir, 'keybindings.json'), { dryRun: opts.dryRun });

    if (opts.withTray && process.platform === 'win32') {
      copyFileSafe(path.join(REPO_ROOT, 'configs', 't3-code', 'T3CodeTray.ps1'), path.join(HOME_DIR, 'bin', 'T3CodeTray.ps1'), { dryRun: opts.dryRun });
      copyFileSafe(path.join(REPO_ROOT, 'configs', 't3-code', 'T3CodeTray.vbs'), path.join(HOME_DIR, 'bin', 'T3CodeTray.vbs'), { dryRun: opts.dryRun });
    }
  }

  if (opts.tools.has('gemini')) {
    const geminiDst = path.join(HOME_DIR, '.gemini', 'config', 'config.json');
    const geminiTmpl = readJsonSafe(path.join(REPO_ROOT, 'configs', 'gemini', 'config.json'));
    const mergedGemini = !opts.forceConfigs && fs.existsSync(geminiDst)
      ? deepMergeObjects(readJsonSafe(geminiDst), geminiTmpl)
      : geminiTmpl;
    writeTextFile(geminiDst, JSON.stringify(mergedGemini, null, 2) + '\n', { dryRun: opts.dryRun });

    const devEffDir = path.join(HOME_DIR, '.gemini', 'config', 'plugins', 'dev-efficiency');
    copyFileSafe(path.join(REPO_ROOT, 'configs', 'gemini', 'plugins', 'dev-efficiency', 'plugin.json'), path.join(devEffDir, 'plugin.json'), { dryRun: opts.dryRun });
    const hooksObj = JSON.parse(expandTemplate(fs.readFileSync(path.join(REPO_ROOT, 'configs', 'gemini', 'plugins', 'dev-efficiency', 'hooks.json'), 'utf8'), vars));
    if (!hasRtk && !opts.forceRtk) {
      delete hooksObj['rtk-compress'];
    }
    writeTextFile(path.join(devEffDir, 'hooks.json'), JSON.stringify(hooksObj, null, 2) + '\n', { dryRun: opts.dryRun });

    syncAntigravitySkills(opts.dryRun);
  }

  if (opts.tools.has('rtk')) {
    const rtkDst = path.join(HOME_DIR, '.rtk', 'filters.toml');
    if (!fs.existsSync(rtkDst) || opts.forceConfigs) {
      copyFileSafe(path.join(REPO_ROOT, 'configs', 'rtk', 'filters.toml'), rtkDst, { dryRun: opts.dryRun });
    }
  }

  if (!hasCrg) {
    warnings.push('code-review-graph binary not found (optional for CRG AST graph & ai-workflow graph sync): install via "uv tool install code-review-graph" or "pip install code-review-graph".');
  }

  console.log(`\nSummary:`);
  console.log(`- Active skill files synced: ${activeFilesCopied}; Archive files synced: ${archiveFilesCopied}`);
  if (opts.tools.has('claude')) {
    console.log(`- Claude skill links: ${linkStats.linked} added, ${linkStats.unlinked} cleaned, ${linkStats.skipped.length} native plugin overrides kept`);
  }
  console.log(`- CLIs detected: rtk=${hasRtk ? 'yes' : 'no'}, ai-workflow=${hasAiWorkflow ? 'yes' : 'no'}, code-review-graph=${hasCrg ? 'yes' : 'no'}, codegraph=${hasCodegraph ? 'yes' : 'no'}`);
  if (warnings.length) {
    console.log(`\nNotes / Next steps:`);
    for (const w of warnings) console.log(`  * ${w}`);
  }

  if (opts.dryRun) {
    console.log('\nDry run complete (no files written).');
    return;
  }

  console.log('\nRunning verification...');
  const verifyArgs = [path.join(REPO_ROOT, 'verify.mjs')];
  if (opts.skipSkills) verifyArgs.push('--skip-skills');
  if (opts.skipArchive) verifyArgs.push('--skip-archive');
  verifyArgs.push(`--tools=${[...opts.tools].join(',')}`);
  const res = spawnSync(process.execPath, verifyArgs, {
    stdio: 'inherit',
    env: { ...process.env, AGENT_SYSTEM_HOME: HOME_DIR },
  });
  process.exit(res.status ?? 1);
}

main();
