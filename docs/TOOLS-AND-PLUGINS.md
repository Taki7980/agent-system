# Companion CLIs, MCP Servers & Plugins

`install.mjs` installs all skills, rules, router, hooks, profiles, and configs automatically. Install the companion binaries and editor plugins below so every hook and MCP server runs at full power.

## 1. Companion CLIs

### RTK (`rtk-ai/rtk`) — Shell Output Compression
Required for `rtk hook claude`, `rtk hook codex`, and OpenCode's `hooks/opencode/rtk.ts`.

- **Windows (winget):**
  ```powershell
  winget install rtk-ai.rtk
  ```
- **macOS / Linux (Homebrew):**
  ```bash
  brew install rtk-ai/tap/rtk
  ```
- **Linux / macOS / Git Bash (curl):**
  ```bash
  curl -fsSL https://raw.githubusercontent.com/rtk-ai/rtk/refs/heads/master/install.sh | sh
  ```
- **Cargo (from source):**
  > **Important:** Do NOT run `cargo install rtk` (that is an unrelated crate called Rust Type Kit). Always pass the git repo:
  ```bash
  cargo install --git https://github.com/rtk-ai/rtk --branch master rtk
  ```
- **Verify:** `rtk --version` and `rtk gain`.

### AI Workflow V3 (`Taki7980/Ai-workflow-V3`) — Context Engine & Shared Memory MCP
A Go-first, agent-agnostic control plane powering both the global `shared-context` MCP (`~/.agents/shared-context`) and per-project `ai-workflow` workspaces (`brief`, `context`, `route`, `search`, `verify`, `handoff`, `compress`, `memory`, `replay`).

- **Windows (PowerShell):**
  ```powershell
  irm https://raw.githubusercontent.com/Taki7980/Ai-workflow-V3/main/install.ps1 | iex
  ```
- **Linux / macOS:**
  ```bash
  curl -fsSL https://raw.githubusercontent.com/Taki7980/Ai-workflow-V3/main/install.sh | sh
  ```
  Both installers verify the binary SHA-256 against release `SHA256SUMS`. Upgrade in place later with `ai-workflow update`.
- **Verify:** `ai-workflow --help` and `ai-workflow version`.
- **Per-project setup (inside repos using `ai-workspace/`):**
  ```bash
  ai-workflow setup
  ai-workflow graph sync
  claude mcp add ai-workflow -- ai-workflow --root /path/to/project mcp
  ```

### Code Review Graph (`code-review-graph` / CRG) — Persistent AST Graph & Blast Radius
Persistent incremental Tree-sitter knowledge graph for zero-token-waste caller/callee navigation, test-coverage lookups, blast-radius analysis, and diff reviews (documented in `skills-archive/hermes/code-review-graph/SKILL.md`).

- **Install:**
  ```bash
  uv tool install code-review-graph
  # or:
  pip install code-review-graph
  ```
- **Verify:** `code-review-graph --version`.
- **Key commands:**
  - `code-review-graph build` / `update` (build or incrementally refresh the Tree-sitter AST graph)
  - `code-review-graph query callers_of|callees_of|tests_for|imports_of|importers_of <SYMBOL>`
  - `code-review-graph impact` / `detect-changes` / `dead-code` / `status` / `wiki` / `visualize`
- **AI Workflow V3 integration:** Run `ai-workflow graph sync` (check with `ai-workflow graph status`) so `ai-workflow brief` incorporates freshness-validated CRG structural graph evidence and warns if the graph becomes stale.

### CodeGraph (`@colbymchenry/codegraph`) — Structural Symbol Graph MCP
Powers the `codegraph` MCP server across Claude Code, Codex, and OpenCode.

```bash
npm install -g @colbymchenry/codegraph
```
- **Verify:** `codegraph --version`.

### Optional CLIs (For Specific Skills)
- **`ast-grep`** (required by `skills-archive/hermes/ast-grep`, since the 50 MB `sg.exe` binary is excluded from Git):
  - Windows: `winget install ast-grep.ast-grep`
  - macOS / Linux: `brew install ast-grep`
  - npm: `npm install -g @ast-grep/cli`
- **NotebookLM CLI** (required by `skills/notebooklm` and `scripts/nlm_auth_refresh.py`):
  ```bash
  uv tool install notebooklm-mcp-cli
  nlm login
  ```
- **Agent Browser** (required by `skills/agent-browser`):
  ```bash
  npm install -g agent-browser
  ```

## 2. Claude Code Plugins & Marketplaces

`configs/claude/settings.json` pre-configures `extraKnownMarketplaces` and `enabledPlugins` for:
- `caveman@caveman` (`JuliusBrussee/caveman`)
- `ponytail@ponytail` (`DietrichGebert/ponytail`)
- `humanizer@humanizer` (`blader/humanizer`)
- `context7@anthropic-plugin-directory`
- `security-guidance@anthropic-plugin-directory`
- `typescript-lsp@claude-plugins-official`
- `gopls-lsp@claude-plugins-official`

Inside Claude Code (or via CLI), add the third-party marketplaces and install the enabled plugins:
```text
/plugin marketplace add JuliusBrussee/caveman
/plugin marketplace add DietrichGebert/ponytail
/plugin marketplace add blader/humanizer
/plugin install caveman@caveman
/plugin install ponytail@ponytail
/plugin install humanizer@humanizer
/plugin install context7@anthropic-plugin-directory
/plugin install security-guidance@anthropic-plugin-directory
/plugin install typescript-lsp@claude-plugins-official
/plugin install gopls-lsp@claude-plugins-official
```
After installing plugins, re-run `pwsh -File ~/.agents/link-agents.ps1` (Windows) or `bash ~/.agents/link-agents.sh` (macOS/Linux) so any skill duplicated by a plugin is automatically unlinked from `~/.claude/skills`.

> **Subscription note:** If you use Claude Code with a Pro/Max subscription and also have `ANTHROPIC_API_KEY` set in your shell environment for other tools, add `"ANTHROPIC_API_KEY": ""` inside `env` in `~/.claude/settings.json` so Claude Code uses your subscription login instead of API billing.

## 3. OpenCode Plugin Dependency

`hooks/opencode/rtk.ts` imports `@opencode-ai/plugin`. After running `install.mjs`, install the dependency once:
```bash
cd ~/.config/opencode && npm install
```

## 4. Codex Plugins

`configs/codex/config.toml` configures:
- `ponytail` (`https://github.com/DietrichGebert/ponytail.git`)
- `i-have-adhd` (`https://github.com/ayghri/i-have-adhd.git`)

Codex automatically clones configured marketplaces on startup and disables the duplicate library copies in `~/.agents/skills/` via `[[skills.config]]`.
