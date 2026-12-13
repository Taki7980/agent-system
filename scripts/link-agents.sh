#!/usr/bin/env bash
# Wires the canonical agent home (~/.agents) into Claude Code, Codex, OpenCode, and Antigravity on macOS/Linux.
# Idempotent. Re-run after adding skills or if a tool loses its links.
set -euo pipefail

SRC_SKILLS="${HOME}/.agents/skills"
CLAUDE_SKILLS="${HOME}/.claude/skills"

mkdir -p "$CLAUDE_SKILLS"

# 1. Sync Claude skill symlinks (include all library skills; skip only enabled native plugin & synced duplicates; clean dead links and .trash)
if [ -d "$CLAUDE_SKILLS/.trash" ]; then
  rm -rf "$CLAUDE_SKILLS/.trash"
  echo "[claude] removed .trash"
fi

native_names=""
if command -v node >/dev/null 2>&1; then
  native_names="$(node -e '
    const fs = require("fs"), path = require("path"), os = require("os");
    const home = os.homedir();
    const roots = [path.join(home, ".claude", "skills", "synced")];
    let enabledPluginIds = null;
    const sf = path.join(home, ".claude", "settings.json");
    if (fs.existsSync(sf)) {
      try {
        const em = JSON.parse(fs.readFileSync(sf, "utf8")).enabledPlugins;
        if (em && typeof em === "object") {
          enabledPluginIds = new Set(Object.entries(em).filter(([, v]) => v === true).map(([k]) => k));
        }
      } catch {}
    }
    const pf = path.join(home, ".claude", "plugins", "installed_plugins.json");
    if (fs.existsSync(pf)) {
      try {
        const j = JSON.parse(fs.readFileSync(pf, "utf8"));
        for (const [id, arr] of Object.entries(j.plugins || {})) {
          if (enabledPluginIds !== null && !enabledPluginIds.has(id)) continue;
          for (const entry of (Array.isArray(arr) ? arr : [arr])) {
            if (entry && entry.installPath) roots.push(entry.installPath);
          }
        }
      } catch {}
    }
    const found = new Set();
    function walk(d) {
      if (!fs.existsSync(d)) return;
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.name === ".staging") continue;
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.isFile() && e.name === "SKILL.md") {
          const head = fs.readFileSync(p, "utf8").slice(0, 2048);
          const m = head.match(/^name:\s*["'\'']?([^"'\''\s]+)/m);
          found.add(m ? m[1] : path.basename(path.dirname(p)));
        }
      }
    }
    roots.forEach(walk);
    console.log([...found].join("\n"));
  ')"
fi

is_native() {
  local name="$1"
  if [ -z "$native_names" ]; then return 1; fi
  printf '%s\n' "$native_names" | grep -Fxq "$name"
}

for entry in "$CLAUDE_SKILLS"/*; do
  [ -L "$entry" ] || continue
  target="$(readlink "$entry" || true)"
  case "$target" in
    "$SRC_SKILLS"/*)
      base="$(basename "$entry")"
      if [ ! -d "$target" ] || is_native "$base"; then
        rm "$entry"
        echo "[claude] unlinked $base"
      fi
      ;;
  esac
done

added=0
skipped=""
for skill_dir in "$SRC_SKILLS"/*; do
  [ -d "$skill_dir" ] || continue
  [ -f "$skill_dir/SKILL.md" ] || continue
  name="$(basename "$skill_dir")"
  if [ -e "$CLAUDE_SKILLS/$name" ] || [ -L "$CLAUDE_SKILLS/$name" ]; then
    continue
  fi
  if is_native "$name"; then
    skipped="${skipped:+$skipped, }$name"
    continue
  fi
  ln -s "$skill_dir" "$CLAUDE_SKILLS/$name"
  added=$((added + 1))
done
echo "[claude] linked $added new; skipped (native plugin copy): ${skipped:-none}"

# 2. Hardlink canonical AGENTS.md into Codex, OpenCode, and Antigravity (fallback to symlink); verify Claude import
RULES="${HOME}/.agents/AGENTS.md"
for dst in \
  "${HOME}/.codex/AGENTS.md" \
  "${HOME}/.config/opencode/AGENTS.md" \
  "${HOME}/.gemini/config/plugins/dev-efficiency/rules/AGENTS.md"; do
  mkdir -p "$(dirname "$dst")"
  if [ -e "$dst" ] && cmp -s "$RULES" "$dst"; then
    continue
  fi
  if [ -e "$dst" ] && [ "$dst" -nt "$RULES" ]; then
    bak="${dst}.bak-$(date +%Y%m%d%H%M%S)"
    mv "$dst" "$bak"
    echo "[rules] WARNING: $dst differed from canonical; saved to $bak"
  elif [ -e "$dst" ] || [ -L "$dst" ]; then
    rm -f "$dst"
  fi
  ln "$RULES" "$dst" 2>/dev/null || ln -s "$RULES" "$dst"
  echo "[rules] linked $dst"
done

CLAUDE_MD="${HOME}/.claude/CLAUDE.md"
if [ ! -f "$CLAUDE_MD" ] || ! head -n 1 "$CLAUDE_MD" | grep -q '@~/.agents/AGENTS.md'; then
  echo "[rules] WARNING: $CLAUDE_MD does not import @~/.agents/AGENTS.md on line 1" >&2
  exit 1
fi

# 3. Auto-sync Claude settings.json skillOverrides so every library skill stays user-invocable-only
CLAUDE_SETTINGS="${HOME}/.claude/settings.json"
if [ -f "$CLAUDE_SETTINGS" ] && command -v node >/dev/null 2>&1; then
  node - "$CLAUDE_SETTINGS" "$SRC_SKILLS" <<'NODE'
const fs = require("fs"), path = require("path");
const [settingsPath, skillsDir] = process.argv.slice(2);
const cfg = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
const libSkills = fs.readdirSync(skillsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(skillsDir, d.name, "SKILL.md")))
  .map((d) => d.name)
  .sort();
const next = { ...(cfg.skillOverrides || {}) };
let changed = 0;
for (const name of libSkills) {
  if (next[name] !== "user-invocable-only") {
    next[name] = "user-invocable-only";
    changed++;
  }
}
if (changed > 0) {
  cfg.skillOverrides = next;
  fs.writeFileSync(settingsPath, JSON.stringify(cfg, null, 2) + "\n", "utf8");
}
console.log(`[claude] skillOverrides synced (${libSkills.length} library skills, ${changed} updated)`);
NODE
fi

# 4. Ensure Codex config.toml has no disabled managed-skills block so all library skills stay accessible in Codex & T3 Code
CODEX_TOML="${HOME}/.codex/config.toml"
if [ -f "$CODEX_TOML" ] && command -v node >/dev/null 2>&1; then
  node - "$CODEX_TOML" "$SRC_SKILLS" <<'NODE'
const fs = require("fs"), path = require("path");
const [tomlPath, skillsDir] = process.argv.slice(2);
const raw = fs.readFileSync(tomlPath, "utf8");
const libCount = fs.readdirSync(skillsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(skillsDir, d.name, "SKILL.md")))
  .length;
const re = /(?:\r?\n)*# BEGIN MANAGED SKILLS[\s\S]*?# END MANAGED SKILLS(?:\r?\n)*/;
if (re.test(raw)) {
  const nl = raw.includes("\r\n") ? "\r\n" : "\n";
  const updated = raw.replace(re, nl + nl).trimEnd() + nl;
  fs.writeFileSync(tomlPath, updated, "utf8");
  console.log(`[codex] removed disabled managed-skills block from config.toml (${libCount} library skills enabled)`);
} else {
  console.log("[codex] config.toml already has no disabled skills block");
}
NODE
fi

# 5. Link canonical skills into Antigravity (~/.gemini/config/skills + skills.json + T3 Code isolated profiles)
GEMINI_CONFIG_DIR="${HOME}/.gemini/config"
mkdir -p "$GEMINI_CONFIG_DIR"
GEMINI_SKILLS_LINK="${GEMINI_CONFIG_DIR}/skills"
if [ -L "$GEMINI_SKILLS_LINK" ] && [ "$(readlink "$GEMINI_SKILLS_LINK")" = "$SRC_SKILLS" ]; then
  :
else
  rm -rf "$GEMINI_SKILLS_LINK"
  ln -s "$SRC_SKILLS" "$GEMINI_SKILLS_LINK"
  echo "[antigravity] linked $GEMINI_SKILLS_LINK -> $SRC_SKILLS"
fi

if command -v node >/dev/null 2>&1; then
  node - "$HOME" "$SRC_SKILLS" "$GEMINI_CONFIG_DIR" <<'NODE'
const fs = require("fs"), path = require("path");
const [home, srcSkills, geminiConfigDir] = process.argv.slice(2);
const extraSkillRoots = [
  path.join(srcSkills, "build-report", "report-to-google-doc", "SKILL.md"),
  path.join(srcSkills, "build-report", "report-to-google-slides", "SKILL.md"),
  path.join(srcSkills, "build-report", "report-to-pdf", "SKILL.md"),
  path.join(home, ".codex", "skills", ".system"),
  path.join(geminiConfigDir, "plugins", "egm", "skills"),
  path.join(geminiConfigDir, "plugins", "egm", "openai", "skills"),
];
const entries = [];
for (const p of extraSkillRoots) {
  if (fs.existsSync(p)) entries.push({ path: p });
}
const syncedRoot = path.join(home, ".claude", "skills", "synced");
if (fs.existsSync(syncedRoot)) {
  const found = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === ".staging") continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile() && e.name === "SKILL.md") found.push(full);
    }
  })(syncedRoot);
  found.sort();
  for (const f of found) entries.push({ path: f });
}
const content = JSON.stringify({ entries }, null, 2) + "\n";
const geminiSkillsJson = path.join(geminiConfigDir, "skills.json");
fs.writeFileSync(geminiSkillsJson, content, "utf8");
console.log(`[antigravity] wrote ${geminiSkillsJson} (${entries.length} entries)`);

const t3AgRoot = path.join(home, ".t3", "userdata", "providers", "antigravity");
if (fs.existsSync(t3AgRoot)) {
  const geminiSkillsLink = path.join(geminiConfigDir, "skills");
  const devEffSrc = path.join(geminiConfigDir, "plugins", "dev-efficiency");
  for (const prof of fs.readdirSync(t3AgRoot, { withFileTypes: true })) {
    if (!prof.isDirectory()) continue;
    const profCfg = path.join(t3AgRoot, prof.name, "config");
    fs.mkdirSync(profCfg, { recursive: true });
    const profSkills = path.join(profCfg, "skills");
    if (!(fs.existsSync(profSkills) && fs.lstatSync(profSkills).isSymbolicLink() && fs.readlinkSync(profSkills) === geminiSkillsLink)) {
      fs.rmSync(profSkills, { recursive: true, force: true });
      fs.symlinkSync(geminiSkillsLink, profSkills);
      console.log(`[t3-antigravity] linked ${profSkills} -> ${geminiSkillsLink}`);
    }
    fs.writeFileSync(path.join(profCfg, "skills.json"), content, "utf8");
    if (fs.existsSync(devEffSrc)) {
      const profPlugins = path.join(profCfg, "plugins");
      fs.mkdirSync(profPlugins, { recursive: true });
      const profDevEff = path.join(profPlugins, "dev-efficiency");
      if (!(fs.existsSync(profDevEff) && fs.lstatSync(profDevEff).isSymbolicLink() && fs.readlinkSync(profDevEff) === devEffSrc)) {
        fs.rmSync(profDevEff, { recursive: true, force: true });
        fs.symlinkSync(devEffSrc, profDevEff);
        console.log(`[t3-antigravity] linked ${profDevEff} -> ${devEffSrc}`);
      }
    }
  }
}
NODE
fi

# 6. Validate skill library & router integrity
if command -v node >/dev/null 2>&1 && [ -f "${HOME}/.agents/scripts/skill-router.js" ]; then
  node "${HOME}/.agents/scripts/skill-router.js" --audit
fi
