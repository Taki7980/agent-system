#!/usr/bin/env bash
# Wires the canonical agent home (~/.agents) into Claude Code, Codex, and OpenCode on macOS/Linux.
# Idempotent. Re-run after adding skills or if a tool loses its links.
set -euo pipefail

SRC_SKILLS="${HOME}/.agents/skills"
CLAUDE_SKILLS="${HOME}/.claude/skills"
CODEX_ONLY_RE='^(artifact-template-|figma-)|^(control-in-app-browser|imagegen|openai-docs|plugin-creator|plugin-management|skill-installer|template-creator|yeet|gmail|slack|documents|presentations|spreadsheets|pdf)$'

mkdir -p "$CLAUDE_SKILLS"

# Collect skill names already provided by installed Claude Code plugins or synced folder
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

# Remove stale symlinks pointing into ~/.agents/skills that were deleted, became Codex-only, or now come from a plugin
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

# Hardlink canonical ~/.agents/AGENTS.md to Codex and OpenCode (fallback to symlink across filesystems)
RULES="${HOME}/.agents/AGENTS.md"
for dst in "${HOME}/.codex/AGENTS.md" "${HOME}/.config/opencode/AGENTS.md"; do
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
