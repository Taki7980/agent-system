import fs from 'node:fs';
import path from 'node:path';

export function collectNativeClaudePluginSkills(home, enabledPlugins = {}) {
  const roots = [path.join(home, '.claude', 'skills', 'synced')];
  const pluginsFile = path.join(home, '.claude', 'plugins', 'installed_plugins.json');
  if (fs.existsSync(pluginsFile)) {
    try {
      const data = JSON.parse(fs.readFileSync(pluginsFile, 'utf8'));
      for (const [pluginId, entryList] of Object.entries(data.plugins || {})) {
        if (enabledPlugins[pluginId] !== true) continue;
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
