# agent-system

A complete, portable AI agent operating system built around **one canonical skill and rule library (`~/.agents`)**, wired automatically into **Claude Code, OpenAI Codex, OpenCode, T3 Code, Antigravity/Gemini, and RTK**, and paired with **[AI Workflow V3](https://github.com/Taki7980/Ai-workflow-V3)** + **Code Review Graph (`code-review-graph` / CRG)** for bounded context retrieval and AST blast-radius analysis.

Includes **513 skills** (182 active + 331 archived Hermes skills, including [`code-review-graph`](./skills-archive/hermes/code-review-graph/SKILL.md)), a zero-LLM **BM25 + regex skill router**, **15 specialist role profiles**, **cross-tool token-optimization & precision playbooks**, and a **one-paste agent setup prompt** that installs and verifies everything automatically.

---

## One-Paste Agent Setup Prompt

Copy and paste the entire prompt below into **Claude Code, Codex, OpenCode, T3 Code, Cursor, or any terminal/IDE coding agent**. The agent will clone this repo, install companion tools, wire everything safely (with backups), and verify the setup.

````markdown
Set up my complete AI agent system from https://github.com/Taki7980/agent-system.git.

Follow these steps carefully without cutting corners or skipping verification:

1. **Clone or update the repository:**
   - Clone `https://github.com/Taki7980/agent-system.git` to `~/agent-system` (if `~/agent-system` already exists, check `git status` and pull `main` cleanly if safe).
   - Verify Node.js >= 18 is installed (`node --version`).

2. **Read the architecture and methods first:**
   - Read `~/agent-system/docs/TOKEN-OPTIMIZATION.md`
   - Read `~/agent-system/docs/ACCURACY-AND-PRECISION.md`
   - Read `~/agent-system/docs/SKILL-ROUTER.md`
   - Read `~/agent-system/docs/T3-CODE-SETUP.md`
   - Read `~/agent-system/docs/TOOLS-AND-PLUGINS.md`
   - Adopt these working rules immediately (bounded reads, turn batching, `skill-router.js --query` on non-trivial tasks, `rtk proxy` when exact output is needed, and verification before claiming done).

3. **Detect OS and installed tools:**
   - Detect Windows / macOS / Linux and check which tools are already installed: `claude`, `codex`, `opencode`, `rtk`, `ai-workflow`, `code-review-graph`, `codegraph`, `ast-grep`, and T3 Code (`~/.t3/userdata` or T3 Code desktop).

4. **Install missing companion CLIs (continue cleanly if an optional step fails or needs login):**
   - **RTK (`rtk-ai/rtk`):**
     - Windows: `winget install rtk-ai.rtk` (or `curl -fsSL https://raw.githubusercontent.com/rtk-ai/rtk/refs/heads/master/install.sh | sh` in Git Bash)
     - macOS/Linux: `brew install rtk-ai/tap/rtk` or `curl -fsSL https://raw.githubusercontent.com/rtk-ai/rtk/refs/heads/master/install.sh | sh`
     - NEVER run bare `cargo install rtk` (different crate). Use `--git https://github.com/rtk-ai/rtk --branch master` if building from source.
   - **AI Workflow V3 (`ai-workflow` — SHA-256-verified control plane & `shared-context` MCP):**
     - Windows PowerShell: `irm https://raw.githubusercontent.com/Taki7980/Ai-workflow-V3/main/install.ps1 | iex`
     - macOS/Linux: `curl -fsSL https://raw.githubusercontent.com/Taki7980/Ai-workflow-V3/main/install.sh | sh`
     - Verify with `ai-workflow --help`. Inside any project repo, run `ai-workflow setup` (and `ai-workflow graph sync` when CRG is present).
   - **Code Review Graph (`code-review-graph` / CRG — persistent Tree-sitter AST graph & blast-radius CLI):**
     - `uv tool install code-review-graph` or `pip install code-review-graph`
     - Verify with `code-review-graph --version`. Used directly (`query callers_of/callees_of/tests_for`, `impact`, `detect-changes`) and synced into AI Workflow V3 via `ai-workflow graph sync`.
   - **CodeGraph MCP (`@colbymchenry/codegraph`):**
     - `npm install -g @colbymchenry/codegraph`
   - **Optional `ast-grep`** (for the `ast-grep` archived skill): `winget install ast-grep.ast-grep` / `brew install ast-grep` / `npm install -g @ast-grep/cli`.

5. **Run the automated installer:**
   - Run `node ~/agent-system/install.mjs` (automatically backs up existing configs into `~/.agents/backups/`, installs all 513 skills, hardlinks `~/.agents/AGENTS.md` to Codex & OpenCode, links active skills to `~/.claude/skills`, installs `skill-router.js`, RTK hooks, statusline, memory capture/guard/recall scripts, 15 specialist profiles, and merges configs for Claude Code, Codex, OpenCode, T3 Code, Gemini, and RTK).
   - If `rtk` could not be installed in step 4, inform me and run with `--force-rtk` only if I ask, or let `install.mjs` safely omit RTK hooks until `rtk` is installed.
   - On Windows, if T3 Code is installed, ask me whether I also want the background tray supervisor (`node ~/agent-system/install.mjs --with-tray`).

6. **Finish tool-specific plugin & dependency setup:**
   - **OpenCode:** If `~/.config/opencode/package.json` exists, run `npm install` inside `~/.config/opencode` so `plugins/rtk.ts` resolves `@opencode-ai/plugin`.
   - **Claude Code:** If `claude` is installed, ensure marketplaces (`JuliusBrussee/caveman`, `DietrichGebert/ponytail`, `blader/humanizer`) and plugins (`caveman@caveman`, `ponytail@ponytail`, `humanizer@humanizer`, `context7@anthropic-plugin-directory`, `security-guidance@anthropic-plugin-directory`, `typescript-lsp@claude-plugins-official`, `gopls-lsp@claude-plugins-official`) are installed/enabled (or give me the exact `/plugin` commands if interactive session is required), then re-run `pwsh -File ~/.agents/link-agents.ps1` (Windows) or `bash ~/.agents/link-agents.sh` (macOS/Linux).

7. **Verify everything end-to-end:**
   - Run `node ~/agent-system/verify.mjs`
   - Run `node ~/.claude/hooks/skill-router.js --test`
   - Confirm both exit `0`.

8. **Final report:**
   - Summarize: files & counts installed, verification command outputs, companion CLIs installed vs missing (`rtk`, `ai-workflow`, `code-review-graph`, `codegraph`, `ast-grep`), any tool needing restart (e.g., T3 Code, Claude Code) or authentication (e.g., NotebookLM `nlm login`), how to onboard any repo with `ai-workflow setup && ai-workflow graph sync`, and remind me to personalize `~/.agents/preferences.md` (name, GitHub handle, stack/UI defaults).
````

---

## Manual Quick Start

Requires **Node.js >= 18**.

```bash
git clone https://github.com/Taki7980/agent-system.git ~/agent-system
node ~/agent-system/install.mjs
node ~/agent-system/verify.mjs
```

### Installer Flags

| Flag | Effect |
| --- | --- |
| `--dry-run` | Preview every action without modifying files |
| `--tools=claude,codex,opencode,t3,gemini,rtk` | Install only a subset of tools (default: all) |
| `--skip-archive` | Install the 182 active skills only; skip the 331 archived Hermes skills |
| `--skip-skills` | Install rules, router, hooks, profiles, and configs only |
| `--force-configs` | Overwrite existing tool configs instead of merging (backups always saved first) |
| `--force-rtk` | Write RTK hooks even if `rtk` is not yet on `PATH` |
| `--with-adhd` | Add Claude Code `SessionStart` hook for compact `adhd-rules.md` |
| `--with-tray` | Windows only: install `T3CodeTray.ps1` & `.vbs` to `~/bin` |

Existing files are automatically backed up to `~/.agents/backups/pre-agent-system-<timestamp>/` before modification.

---

## Token-Optimization Methods (Zero Quality Loss)

Full guide: [`docs/TOKEN-OPTIMIZATION.md`](./docs/TOKEN-OPTIMIZATION.md)

| Layer | Mechanism | Why It Saves Tokens |
| --- | --- | --- |
| **Skill Router + Overrides** | `router/skill-router.js` + `skillOverrides` (`user-invocable-only` / `name-only`) + `disableBundledSkills: true` | Keeps 182 active skills out of the baseline prompt and 331 archived skills in `INDEX.md`; injects 0–3 matching skill pointers per turn (0 tokens on trivial prompts, once per session). |
| **RTK Command Compression** | `rtk hook claude`, `rtk hook codex`, `hooks/opencode/rtk.ts`, `bashOutputMaxChars: 10000` | Compresses noisy `git`, `gh`, `npm`, `pnpm`, `go`, `cargo`, `docker`, `pytest` output before it enters context. |
| **Prompt-Cache & Turn Discipline** | `rules/AGENTS.md` + `autoCompactWindow: 150000` + T3 `idleCompaction: "onReturn"` | Batches independent reads/checks into one turn, keeps model/effort/tools fixed per task, batches config edits to task end, and starts fresh threads for unrelated work. |
| **System-Prompt Stripping** | `includeGitInstructions: false`, `disableClaudeAiConnectors: true`, `deniedMcpServers`, `permissions.deny` | Cuts ~1.5k/request built-in git instructions (replaced by compact rules), disables unused connectors/artifacts, and blocks reading `node_modules`, `dist`, `*.min.*`, `*.map`, and lockfiles. |
| **Terse Modes** | `caveman` + `ponytail` (`ultra`), `caveman-compress`, 3–6 line reply discipline | Cuts output chatter and bloated prompt files while preserving file paths, security clarity, and evidence. |
| **Off-Context Code & Research** | `ai-workflow` V3 (`brief`/`context`/`search`/`compress`), `code-review-graph` (CRG AST graph), `codegraph` MCP, `notebooklm` (`nlm_ask.py`), `memory/*.js` | Replaces wide reads and full-corpus greps with BM25 + git change-history symbol windows, persistent Tree-sitter caller/impact queries, off-context PDF/video digestion, and zero-LLM prompt memory recall (`<= 1200` chars). |
| **Tiering & Auditing** | `CLAUDE_CODE_SUBAGENT_MODEL=sonnet`, medium/low defaults, `statusline.js`, `scripts/token-audit.js` | Routes routine subagents to Sonnet/free workers and spots cache invalidations or bloated tool outputs. |

---

## Accuracy & Precision Guardrails

Full guide: [`docs/ACCURACY-AND-PRECISION.md`](./docs/ACCURACY-AND-PRECISION.md)

| Guardrail | How It Prevents Quality Loss |
| --- | --- |
| **Verification-First Gate** | Never claim done without running the narrowest meaningful test, type-check, or build; report failed/skipped/unrun checks explicitly. |
| **Never Parse Compressed Output** | Use `rtk proxy <cmd>` whenever exact formatting, stack traces, or machine-parseable output is required; always preserve exit codes. |
| **Multi-Model Review Loops** | [`skills/council`](./skills/council/SKILL.md) (3 flagship providers in parallel, scored rounds) and [`skills/sol-loop`](./skills/sol-loop/SKILL.md) (bounded 3-round adversarial review loop). |
| **Role Separation (`profiles/`)** | 15 specialist contracts separating implementers, independent `testing`, dated-source `code-researcher`, read-only `review`/`security`, and binding `judge` verdicts. |
| **No Code Truncation** | [`skills/full-output-enforcement`](./skills/full-output-enforcement/SKILL.md) bans `// ...`, `// rest of code`, and skeleton shortcuts whenever full files/implementations are requested. |
| **Root-Cause & Bounded Edits** | Read callers, tests, and manifests before editing; make the smallest complete fix at the shared root cause; turn repeated mistakes into lint rules, types, hooks, or tests. |
| **AST Blast-Radius & Freshness** | [`code-review-graph`](./skills-archive/hermes/code-review-graph/SKILL.md) (`query callers_of/callees_of/tests_for`, `impact`, `detect-changes`) synced via `ai-workflow graph sync`, plus `ai-workflow brief`/`verify` (`co_changed_files`, shell-free checks, run journals). |

---

## Core Code-Intelligence Stack: AI Workflow V3 + Code Review Graph

Alongside the global hooks and skill library, this setup relies on two dedicated local tools for large and multi-repo codebases:

- **[AI Workflow V3](https://github.com/Taki7980/Ai-workflow-V3) (`ai-workflow`):** A Go-first, agent-agnostic control plane (`brief`, `context`, `route`, `search`, `compress`, `verify`, `handoff`, `memory`, `replay`) plus an MCP server (`ai-workflow mcp`). It combines deterministic lane/risk routing, BM25 + file-level + git change-history symbol retrieval, `co_changed_files` edit reminders, shell-free `verify`, and global `shared-context` memory (`--root ~/.agents/shared-context mcp`).
- **Code Review Graph (`code-review-graph` / CRG):** A persistent incremental Tree-sitter AST knowledge graph (`build`, `update`, `query`, `impact`, `detect-changes`, `dead-code`, `wiki`, `visualize`) with a dedicated skill at [`skills-archive/hermes/code-review-graph/SKILL.md`](./skills-archive/hermes/code-review-graph/SKILL.md). It answers caller/callee, test-coverage, and blast-radius queries structurally instead of flooding context with recursive greps.
- **Together (`ai-workflow graph sync`):** Syncs the CRG AST graph with AI Workflow V3 freshness manifests so `ai-workflow brief` includes validated structural evidence and warns when the graph is stale.

Onboard any project repository with:

```bash
cd /path/to/your-project
ai-workflow setup
ai-workflow graph sync
claude mcp add ai-workflow -- ai-workflow --root /path/to/your-project mcp
```

---

## Skill Library (513 Skills)

- **182 Active Skills (`skills/`):** Linked into `~/.agents/skills/` (Codex & OpenCode read directly; `link-agents.ps1` / `link-agents.sh` junction/symlink into `~/.claude/skills/`, excluding Codex-only connector skills and skills already provided by installed Claude plugins). Includes frontend engineering (`impeccable`, `emil-design-eng`, `gpt-taste`, `animate`), debugging/refactoring (`diagnosing-bugs`, `safe-refactor`, `tdd`, `architect`, `blast-radius`), multi-model review (`council`, `sol-loop`, `review-agent`), token workflows (`caveman*`, `ponytail*`, `full-output-enforcement`), security (`owasp-top-10-testing`, `*-strix`), GitHub/PR workflows (`file-pr`, `gh-fix-ci`, `gh-address-comments`), data/analytics (`duckdb`, `validate-data`, `visualize-data`), Stripe, NotebookLM, and more.
- **331 Archived Hermes Skills (`skills-archive/hermes/`):** Indexed in [`skills-archive/hermes/INDEX.md`](./skills-archive/hermes/INDEX.md) (zero baseline token cost; agents grep `INDEX.md` and read only the needed `SKILL.md`).

---

## Repository Map

```text
agent-system/
├── install.mjs                 # Cross-platform installer (backs up, merges configs, links skills/rules)
├── verify.mjs                  # End-to-end verification (SHA-256 sync, skill-router --test, memory selftests, JSON checks)
├── rules/                      # Canonical AGENTS.md, CLAUDE.md, and customizable preferences.md
├── router/                     # BM25 + regex + AUTO_INTENT skill-router.js
├── hooks/
│   ├── claude/                 # statusline.js, caveman-statusline.ps1, adhd-activate.js, adhd-rules.md
│   └── opencode/               # rtk.ts plugin
├── memory/                     # memory-recall.js, memory-capture.js, memory-guard.js
├── scripts/                    # link-agents.ps1, link-agents.sh, token-audit.js, index_skill_archive.py, nlm_auth_refresh.py
├── profiles/                   # 15 specialist agent role contracts (root-router, orchestrator, judge, testing, etc.)
├── configs/                    # Portable sanitized configs for Claude Code, Codex, OpenCode, T3 Code, Gemini, RTK
├── docs/                       # Playbooks for token optimization, accuracy/precision, skill router, T3 Code, companion CLIs
├── skills/                     # 182 active canonical skills
└── skills-archive/hermes/      # 331 archived Hermes skills + INDEX.md
```

---

## License

Scripts, configs, hooks, router, and documentation in this repository are licensed under the [MIT License](./LICENSE). Bundled skills under `skills/` and `skills-archive/` retain their respective upstream licenses.
