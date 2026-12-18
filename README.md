# agent-system

A complete, portable AI agent operating system built around **one canonical skill and rule library (`~/.agents`)**, wired automatically into **Claude Code, OpenAI Codex, OpenCode, T3 Code, Antigravity/Gemini, and RTK**, and optionally paired with **[AI Workflow V3](https://github.com/Taki7980/Ai-workflow-V3)** + **Code Review Graph (`code-review-graph` / CRG)** for bounded context retrieval and AST blast-radius analysis.

Includes **591 unified skills** under `skills/<folder>` (installed to `~/.agents/skills/<folder>`, all equally available, with [`skills/INDEX.md`](./skills/INDEX.md)), a zero-LLM **v5 BM25 + regex skill router**, **15 specialist role profiles**, and **cross-tool token-optimization & precision playbooks**.

---

## Reducing context use

- The router shortens home paths to `~/` in hints while keeping resolved paths in structured output. It skips paths already in the prompt and tracks repeated suggestions separately per workspace. Across ten sample prompts per host on Claude Code, Codex, OpenCode and Antigravity, total hint size per host fell from 458 to 388 bytes (15.3%). All 40 selections and resolved paths matched.
- From the project root, run `python ~/.agents/scripts/source-slice.py module.py function_name` to read a complete top-level definition without importing the file. Check callers and dependencies separately. The helper rejects missing or ambiguous names.
- The Codex installer adds an optional [snippet profile](configs/codex/snippet.config.toml) if absent. Use `codex exec -p snippet` for self-contained prompts. It disables apps, subagents and shell tools. Keep the default profile for repository work.
- For related read-only questions, keep sources and answers separate within a single request. Split the request when scope is unclear. [AI Workflow V3](https://github.com/Taki7980/Ai-workflow-V3#retrieval-and-quality-benchmarks) also emits compact CLI JSON by default.

In a local experiment with the snippet flags, three injected CPython repairs used 34,335 input tokens versus 38,979 with standard tools (11.9% fewer). Both passed 31/31 checks. This small trial measures Codex only. Removing comments and docstrings left one Gemini repair unverified, so the source helper preserves them within definitions.

## Quick Start

Requires **Node.js >= 18**. The core installer, verifier, skill router, and memory scripts use Node.js built-ins only — **no `npm install` is run automatically**.

```bash
git clone https://github.com/Taki7980/agent-system.git
cd agent-system
node install.mjs --dry-run
node install.mjs
node verify.mjs
```

### Minimal Tool Selection

By default, `install.mjs` configures all 6 supported targets (`claude,codex,opencode,t3,gemini,rtk`) and copies all 591 unified skills to `~/.agents/skills/<folder>`. Narrow the install with `--tools=...` and `--skip-skills`, then pass matching flags to `verify.mjs`:

```bash
# Example: Claude Code only, skip skills (rules, router, hooks, profiles, and configs only)
node install.mjs --tools=claude --skip-skills
node verify.mjs --tools=claude --skip-skills
```

Valid `--tools` values: `claude`, `codex`, `opencode`, `t3`, `gemini`, `rtk` (comma-separated, or `all`).

### Isolated / Custom Home (`AGENT_SYSTEM_HOME`)

Both `install.mjs` and `verify.mjs` honor `AGENT_SYSTEM_HOME` in place of `os.homedir()` (`~`), letting you test or stage a complete install without touching your real home directory:

```bash
# bash / zsh
AGENT_SYSTEM_HOME=/tmp/agent-system-test node install.mjs
AGENT_SYSTEM_HOME=/tmp/agent-system-test node verify.mjs
```

```powershell
# PowerShell
$env:AGENT_SYSTEM_HOME = "$PWD\.tmp-home"
node install.mjs
node verify.mjs
```

> Note: `verify.mjs` forwards `AGENT_SYSTEM_HOME` to `HOME`/`USERPROFILE` during sub-checks. Standalone helper scripts (`link-agents.ps1`, `link-agents.sh`, `skill-router.js`) read your normal `HOME`/`USERPROFILE`.

### Installer & Verifier Flags

| Script | Flag | Effect |
| --- | --- | --- |
| `install.mjs` | `--dry-run` | Preview every copy, link, merge, and backup without writing files |
| `install.mjs` | `--tools=claude,codex,opencode,t3,gemini,rtk` | Install only a comma-separated subset of tools (default: all) |
| `install.mjs` | `--skip-skills` | Install rules, router, hooks, profiles, and configs only |
| `install.mjs` | `--force-configs` | Overwrite existing tool configs instead of merging (backups saved first) |
| `install.mjs` | `--force-rtk` | Write RTK hooks even if `rtk` is not yet on `PATH` |
| `install.mjs` | `--with-adhd` | Add Claude Code `SessionStart` hook for compact `adhd-rules.md` |
| `install.mjs` | `--with-tray` | Windows only: install `T3CodeTray.ps1` and `T3CodeTray.vbs` to `~/bin` |
| `verify.mjs` | `--tools=...` | Verify only the selected tool targets (default: all) |
| `verify.mjs` | `--skip-skills` | Skip skill count, `INDEX.md`, and Claude-linked skill checks |

---

## Config Impact & Automatic Backups

`install.mjs` creates canonical assets under `~/.agents/` (or `$AGENT_SYSTEM_HOME/.agents/`) regardless of `--tools`:
- `~/.agents/AGENTS.md` (canonical rules) and `~/.agents/preferences.md` (created only if missing, unless `--force-configs`)
- `~/.agents/skills/` (591 unified skills + [`skills/INDEX.md`](./skills/INDEX.md), unless `--skip-skills`)
- `~/.agents/scripts/` (`skill-router.js`, `token-audit.js`, `rtk-antigravity-hook.js`, helper scripts), `~/.agents/link-agents.ps1`, `~/.agents/link-agents.sh`, `~/.agents/memory/`, `~/.agents/profiles/`, `~/.agents/shared-context/`, and the compatibility shim `~/.claude/hooks/skill-router.js`

Per-tool config impact (applied only for tools included in `--tools`):

| Tool | Targets Modified / Linked | Merge & Safety Behavior |
| --- | --- | --- |
| `claude` | `~/.claude/CLAUDE.md`, `~/.claude/hooks/*`, `~/.claude/skills/*` junctions/symlinks, `~/.claude/settings.json`, `~/.claude.json` | Deep-merges `env`, `skillOverrides`, `enabledPlugins`, `extraKnownMarketplaces`, `modelSettings`; unions `permissions`; appends `hooks`/`deniedMcpServers` without duplicates; sets `skillOverrides` for library skills to `user-invocable-only`; skips RTK hooks unless `rtk` is found (or `--force-rtk`); merges `codegraph` / `shared-context` into `~/.claude.json` only when found (or `--force-configs`) |
| `codex` | `~/.codex/AGENTS.md` (hardlink), `~/.codex/hooks.json`, `~/.codex/config.toml` | Merges missing top-level keys and `[section]` blocks into `config.toml`; strips any legacy `# BEGIN MANAGED SKILLS` disabled block so skills remain usable; skips RTK hooks unless `rtk` is found (or `--force-rtk`) |
| `opencode` | `~/.config/opencode/AGENTS.md` (hardlink), `~/.config/opencode/plugins/*`, `package.json`, `opencode.jsonc` | Preserves existing differing `opencode.jsonc` untouched and writes `opencode.agent-system.jsonc` sidecar instead (unless `--force-configs`); does **not** run `npm install` automatically |
| `t3` | `~/.t3/userdata/settings.json`, `client-settings.json`, `keybindings.json` (plus `~/bin/T3CodeTray.*` with `--with-tray`) | Deep-merges `settings.json` and `client-settings.json` while preserving existing `voiceMicrophones`, `voiceMicrophone`, and `favorites` |
| `gemini` | `~/.gemini/config/config.json`, `plugins/dev-efficiency/*`, `skills.json`, and T3 Antigravity profiles | Merges configuration, preserves extra registrations and routes library skills on demand. The RTK hook requires RTK or `--force-rtk`. |
| `rtk` | `~/.rtk/filters.toml` | Written only if missing (unless `--force-configs`) |

**Backups:** Before overwriting or modifying an existing config, script, profile, memory file, or newer `AGENTS.md` target, `install.mjs` saves the original file (preserving its relative path) under:
```text
<AGENT_SYSTEM_HOME>/.agents/backups/pre-agent-system-<timestamp>/
```

---

## Testing & Verification

Run the end-to-end verification script (also invoked automatically at the end of `node install.mjs` without `--dry-run`):

```bash
node verify.mjs
```

`verify.mjs` checks `AGENTS.md` SHA-256 sync, all shipped skill files (including scripts, `skills/INDEX.md`, and wrapper sources), `skill-router.js --test` and `--audit`, `token-audit.js --env`, `memory/*.js --selftest`, JSON validity, and unresolved template placeholders across installed configs.

For repository-level test suites and standalone router checks:

```bash
node --test tests/*.test.mjs
node ~/.agents/scripts/skill-router.js --test
node ~/.agents/scripts/skill-router.js --audit
node ~/.agents/scripts/token-audit.js --env
```

---

## Skill Library (591 Unified Skills) & On-Demand Routing

Use `/name` or `$name` to select a skill through the router. The [index](skills/INDEX.md) lists 591 entries and their compatibility names. For example, `/review-agent` selects the read-only workflow in `code-review`. A short native listing may omit a command. Run `node ~/.agents/scripts/skill-router.js --query "/review-agent"` to resolve it directly.

Each skill lives in `skills/<folder>/`. For merged entries, keep the original authors’ files under `sources/` and update only the entry point to explain how to combine them. Run `python scripts/index_skills.py` after changes. The installer backs up matching legacy entries under `~/.agents/backups/` and leaves customized copies in place. Older separate library directories are no longer indexed.

The ten [TStack workflows](https://github.com/t3dotgg/tstack/tree/b4260d887cf22bd26617cdf86847138577d46414/skills) ship with the active library. For `council`, `file-pr`, `leaving-pr-comments`, and `sol-loop`, update `sources/upstream.md` while preserving the wrapper and `sources/previous.md`. Outside T3 Code, `babysit-pr` uses Python 3 and the GitHub CLI.

- **591 Unified Skills (`skills/<folder>`):** Installed into `~/.agents/skills/<folder>`, all equally available across hosts with on-demand routing (index at [`skills/INDEX.md`](./skills/INDEX.md)):
  - Claude Code junctions/symlinks skills into `~/.claude/skills/` (skipping enabled native plugin/synced duplicates) and marks them `user-invocable-only` in `skillOverrides`.
  - Codex & T3 Code keep all skills enabled (removing any legacy `# BEGIN MANAGED SKILLS` disabled block).
  - Antigravity and T3 profiles use the shared router. Type `use /<skill>` for an explicit request.
  - OpenCode reads skills on demand via `hooks/opencode/skill-router.ts`.

---

## Token-Optimization & Accuracy Guardrails

- **Token Optimization ([`docs/TOKEN-OPTIMIZATION.md`](./docs/TOKEN-OPTIMIZATION.md)):** On-demand skill routing (`router/skill-router.js` v5: 0–2 non-conflicting skills per turn, 0 on trivial/question prompts), RTK ultra-compact CLI compression (`rtk proxy <cmd>` when exact output is needed), prompt-cache/turn discipline (`autoCompactWindow: 100000`, `idleCompaction: "onReturn"`), system-prompt stripping (`includeGitInstructions: false`, `disableClaudeAiConnectors: true`, `permissions.deny`), lean default plugins, and off-context code/research tools.
- **Accuracy & Precision ([`docs/ACCURACY-AND-PRECISION.md`](./docs/ACCURACY-AND-PRECISION.md)):** Verification-first gate, never parse compressed `rtk` output, multi-model review (`council`, `sol-loop`), 15 specialist role profiles (`profiles/`), `full-output-enforcement`, bounded root-cause edits, and structural blast-radius checks.

---

## Optional Dependencies & Advanced Setup

Everything below is **optional** and separate from the core Quick Start. `install.mjs` detects installed CLIs automatically and skips missing optional integrations without failing.

### 1. OpenCode Plugin Dependencies (Manual `npm install`)

`install.mjs` copies `hooks/opencode/rtk.ts`, `hooks/opencode/skill-router.ts`, and `configs/opencode/package.json` to `~/.config/opencode/`, **without** running `npm install`. If you use OpenCode with these plugins, install `@opencode-ai/plugin` manually:

```bash
cd ~/.config/opencode && npm install
```

### 2. Optional Companion CLIs

See [`docs/TOOLS-AND-PLUGINS.md`](./docs/TOOLS-AND-PLUGINS.md) for install commands and verification:
- **`rtk` (`rtk-ai/rtk`):** Shell output compression for Claude Code, Codex, OpenCode, and Antigravity. (Do **not** run bare `cargo install rtk`.)
- **`ai-workflow` ([AI Workflow V3](https://github.com/Taki7980/Ai-workflow-V3)):** Context engine + `shared-context` MCP (`~/.agents/shared-context`). Per-repo setup: `ai-workflow setup && ai-workflow graph sync`.
- **`code-review-graph` (CRG):** Persistent Tree-sitter AST knowledge graph (`uv tool install code-review-graph` or `pip install code-review-graph`).
- **`codegraph` (`@colbymchenry/codegraph`):** Structural symbol-graph MCP (`npm install -g @colbymchenry/codegraph`).
- **`ast-grep`:** Structural AST search/rewrite CLI used by `skills/ast-grep` (`use ast-grep` when installed).
- **`nlm` (`notebooklm-mcp-cli`) & `agent-browser`:** Required only if you use `skills/notebooklm` or `skills/agent-browser`.

### 3. Optional T3 Code & Windows Tray Setup

See [`docs/T3-CODE-SETUP.md`](./docs/T3-CODE-SETUP.md) for T3 Code configuration details and the optional Windows system-tray supervisor (`node install.mjs --tools=t3 --with-tray`).

### 4. Optional One-Paste Agent Setup Prompt

If you prefer an AI coding agent to run the clone, optional companion CLI installs, `install.mjs`, and verification interactively, paste this prompt into Claude Code, Codex, OpenCode, or T3 Code:

````markdown
Set up my AI agent system from https://github.com/Taki7980/agent-system.git.

1. Clone or update the repo at `~/agent-system` and verify Node.js >= 18 (`node --version`).
2. Read `~/agent-system/docs/TOKEN-OPTIMIZATION.md`, `ACCURACY-AND-PRECISION.md`, `SKILL-ROUTER.md`, `T3-CODE-SETUP.md`, and `TOOLS-AND-PLUGINS.md`.
3. Preview the install with `cd ~/agent-system && node install.mjs --dry-run` (use `--tools=...` or `--skip-skills` only if I ask).
4. Optionally check/install companion CLIs (`rtk`, `ai-workflow`, `code-review-graph`, `codegraph`, `ast-grep`) — continue cleanly if any optional tool is skipped or needs login. Never run bare `cargo install rtk`.
5. Run `node install.mjs` (backs up modified configs into `~/.agents/backups/`, installs 591 unified skills to `~/.agents/skills/<folder>`, wires rules, v5 router, hooks, memory scripts, 15 profiles, and merges tool configs).
6. If OpenCode is used and `~/.config/opencode/package.json` exists, run `cd ~/.config/opencode && npm install` manually so OpenCode plugins resolve `@opencode-ai/plugin`.
7. Verify with `node verify.mjs` and `node --test tests/*.test.mjs`, and report installed counts, detected vs missing optional CLIs, and any tool needing a restart.
````

---

## Troubleshooting

- **`Invalid JSON in existing <file>` during `install.mjs`:** An existing config file (e.g. `~/.claude/settings.json` or `~/.claude.json`) has malformed JSON. Fix the JSON syntax (remove trailing commas/comments) or back it up manually and run with `--force-configs`.
- **OpenCode did not overwrite `opencode.jsonc` / plugin import error:** When an existing `opencode.jsonc` differs from the template, `install.mjs` leaves yours untouched and writes `~/.config/opencode/opencode.agent-system.jsonc` so you can merge safely. Run `cd ~/.config/opencode && npm install` if `@opencode-ai/plugin` is missing.
- **`verify.mjs` fails after a minimal `--tools=...` or `--skip-skills` install:** Pass the same subset flags to `verify.mjs` (for example, `node verify.mjs --tools=claude --skip-skills`).
- **Missing `rtk`, `ai-workflow`, or `codegraph` warnings:** All three are optional. `install.mjs` omits RTK hooks (unless `--force-rtk`) and skips registering missing MCP servers in `~/.claude.json` (unless `--force-configs`). Install the CLI later and re-run `node install.mjs`.
- **Skill not routing (`use ast-grep`, `/gsd-debug`):** If you previously ran with `--skip-skills`, `~/.agents/skills/` is absent. Re-run `node install.mjs` without `--skip-skills` (or pass `verify.mjs` without `--skip-skills`).
- **Windows PowerShell & RTK caveats:** `install.mjs` uses NTFS directory junctions (no Developer Mode required) and hardlinks with copy fallback. In PowerShell, never run `rtk ls`, `rtk grep`, `rtk wc`, or `rtk tree` (they require POSIX tools); use `rtk proxy <cmd>` whenever exact/uncompressed output is needed.
- **Claude Code using `ANTHROPIC_API_KEY` instead of Pro/Max subscription:** Add `"ANTHROPIC_API_KEY": ""` under `"env"` in `~/.claude/settings.json`.

---

## Repository Map

```text
agent-system/
├── install.mjs                 # Cross-platform installer (backs up, merges configs, links skills/rules/plugins)
├── verify.mjs                  # End-to-end verification (SHA-256 sync, router --test/--audit, token-audit --env, memory selftests)
├── rules/                      # Canonical AGENTS.md, CLAUDE.md, and customizable preferences.md
├── router/                     # v5 skill-router.js (installed to ~/.agents/scripts/skill-router.js)
├── hooks/
│   ├── claude/                 # skill-router.js shim, statusline.js, caveman-statusline.ps1, adhd-activate.js, adhd-rules.md
│   └── opencode/               # rtk.ts and skill-router.ts plugins
├── memory/                     # memory-recall.js, memory-capture.js, memory-guard.js
├── scripts/                    # link-agents.ps1, link-agents.sh, rtk-antigravity-hook.js, token-audit.js, index_skills.py, nlm_auth_refresh.py
├── profiles/                   # 15 specialist agent role contracts (root-router, orchestrator, judge, testing, etc.)
├── configs/                    # Portable sanitized configs for Claude Code, Codex, OpenCode, T3 Code, Gemini/Antigravity (dev-efficiency), RTK
├── docs/                       # Playbooks for token optimization, accuracy/precision, skill router, T3 Code, companion CLIs
└── skills/                     # 591 unified canonical skills + INDEX.md
```

---

## License

Scripts, configs, hooks, router, and documentation in this repository are licensed under the [MIT License](./LICENSE). Bundled skills under `skills/` retain their respective upstream licenses.
