#!/usr/bin/env bash
# Wires the canonical agent home (~/.agents) into Claude Code, Codex, OpenCode, and Antigravity on macOS/Linux.
# Idempotent. Re-run after adding skills or if a tool loses its links.
set -euo pipefail

SRC_SKILLS="${HOME}/.agents/skills"
CLAUDE_SKILLS="${HOME}/.claude/skills"
CODEX_ONLY_RE='^(artifact-template-|figma-)|^(control-in-app-browser|imagegen|openai-docs|plugin-creator|plugin-management|skill-installer|template-creator|yeet|gmail|slack|documents|presentations|spreadsheets|pdf)$'

mkdir -p "$CLAUDE_SKILLS"

# 1. Sync Claude skill symlinks (skip Codex-only & plugin-bundled duplicates; clean dead links and .trash)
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
    const pf = path.join(home, ".claude", "plugins", "installed_plugins.json");
    if (fs.existsSync(pf)) {
      try {
        const j = JSON.parse(fs.readFileSync(pf, "utf8"));
        for (const arr of Object.values(j.plugins || {})) {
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
      if [ ! -d "$target" ] || printf '%s' "$base" | grep -Eq "$CODEX_ONLY_RE" || is_native "$base"; then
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
  if printf '%s' "$name" | grep -Eq "$CODEX_ONLY_RE"; then
    continue
  fi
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

# 4. Auto-sync Codex config.toml managed skills block
CODEX_TOML="${HOME}/.codex/config.toml"
if [ -f "$CODEX_TOML" ] && command -v node >/dev/null 2>&1; then
  node - "$CODEX_TOML" "$SRC_SKILLS" <<'NODE'
const fs = require("fs"), path = require("path");
const [tomlPath, skillsDir] = process.argv.slice(2);
const raw = fs.readFileSync(tomlPath, "utf8");
const libSkills = fs.readdirSync(skillsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(skillsDir, d.name, "SKILL.md")))
  .map((d) => d.name)
  .sort();
const begin = "# BEGIN MANAGED SKILLS";
const end = "# END MANAGED SKILLS";
const lines = [begin, "# Auto-generated by ~/.agents/link-agents.sh. Skill router supplies hints per prompt."];
for (const name of libSkills) {
  const md = path.join(skillsDir, name, "SKILL.md");
  lines.push("[[skills.config]]", `path = '${md}'`, "enabled = false", "");
}
lines.push(end);
const block = lines.join("\n");
const re = /# BEGIN MANAGED SKILLS[\s\S]*?# END MANAGED SKILLS/;
const updated = re.test(raw) ? raw.replace(re, block) : raw.trimEnd() + "\n\n" + block + "\n";
if (updated !== raw) {
  fs.writeFileSync(tomlPath, updated, "utf8");
  console.log(`[codex] synced ${libSkills.length} disabled skills in config.toml`);
} else {
  console.log(`[codex] config.toml already up to date (${libSkills.length} skills disabled)`);
}
NODE
fi

# 5. Validate skill library & router integrity
if command -v node >/dev/null 2>&1 && [ -f "${HOME}/.agents/scripts/skill-router.js" ]; then
  node "${HOME}/.agents/scripts/skill-router.js" --audit
fi
