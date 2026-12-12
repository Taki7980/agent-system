# Token Optimization Architecture

This setup cuts token waste across prompt overhead, tool output, research ingestion, turn round-trips, and response verbosity without deleting signal or weakening verification.

## 1. Zero-Cost Skill Discovery (`router/skill-router.js` + `skillOverrides`)

Shipping 180+ skill descriptions in every system prompt bloats every turn before you type a word.

- **System prompt suppression (`configs/claude/settings.json`):**
  - `skillListingMaxDescChars: 250` caps description length.
  - `disableBundledSkills: true` stops unused built-in skill catalogs from loading.
  - `skillOverrides` marks ~195 specialized skills as `user-invocable-only` or `name-only`, removing bulky descriptions from the baseline prompt.
- **Cold archive (`skills-archive/hermes/INDEX.md`):**
  - 331 specialized Hermes skills are stored outside the active skill folders and indexed in a one-line-per-skill `INDEX.md`. Agents search `INDEX.md` only when no active skill fits (0 baseline tokens).
- **Dynamic per-prompt injection (`router/skill-router.js`):**
  - Runs on `UserPromptSubmit` in Claude Code (`configs/claude/settings.json`) and Codex (`configs/codex/hooks.json`), or via `node ~/.claude/hooks/skill-router.js --query "<task>"` for T3 Code, OpenCode, and Antigravity.
  - Injects at most 3 skill pointers (`MAX = 3`) per prompt, deduplicated per session (`os.tmpdir()/claude-skill-router`), and emits **0 tokens** on trivial or everyday coding prompts.

## 2. Shell Output Compression (`rtk-ai/rtk`)

Long test logs, git diffs, directory trees, and build output are one of the largest sources of context bloat.

- **Claude Code (`PreToolUse`):** `rtk hook claude` rewrites `Bash` calls and filtered `PowerShell` commands (`git`, `gh`, `go`, `npm`, `npx`, `pnpm`, `cargo`, `docker`, `pytest`, `cat`).
- **Codex (`PreToolUse`):** `rtk hook codex` intercepts `^Bash$`.
- **OpenCode (`hooks/opencode/rtk.ts`):** `tool.execute.before` runs `rtk rewrite` on `bash` and `shell` tool calls.
- **Output cap:** `bashOutputMaxChars: 10000` in `configs/claude/settings.json` prevents runaway stdout dumps.
- **Safety caveat:** Never parse compressed `rtk` output programmatically. Use `rtk proxy <cmd>` whenever exact formatting, full diagnostics, or JSON parsing is needed. On Windows PowerShell, skip `rtk ls`, `rtk grep`, `rtk wc`, and `rtk tree` (they require POSIX/Git Bash binaries).

## 3. Prompt-Cache Discipline & Turn Batching

Because every turn re-sends the entire conversation prefix, **extra turns and prefix invalidations cost far more than output length**.

- **Keep the prefix stable (`rules/AGENTS.md`, `rules/CLAUDE.md`):**
  - Keep model, reasoning effort, active tools, and MCP servers fixed within a task.
  - Batch edits to agent settings, plugins, or MCP configs into one change at the end of a task (mid-session edits invalidate running threads' prompt caches).
- **Parallelize independent work:** Run independent file reads, searches, and checks in a single batch rather than one per turn.
- **Session hygiene:**
  - Start a fresh session (`/clear` or a new thread) when switching to unrelated work.
  - Resume the exact project session for corrections instead of restarting cold.
  - Configure `autoCompactWindow: 150000` in Claude `modelSettings` and `idleCompaction: "onReturn"` in T3 Code (`configs/t3-code/settings.json`).
  - Avoid automatic micro-compaction loops that rewrite early history and break prefix caches.
- **Compact handoffs:** When compacting or reaching ~120k tokens (`/handoff`), preserve only goal, project/machine, constraints, changed paths, decisions, verification results, blockers, and next action. Keep bulky logs on disk and pass paths.

## 4. System-Prompt Bloat Removal

Every unused feature enabled by default adds recurring tokens on every turn:

- `includeGitInstructions: false` in `configs/claude/settings.json` removes Claude Code's built-in ~1.5k-token git instructions per request, replaced by a compact 1-line Git safety section in `rules/CLAUDE.md`.
- `disableClaudeAiConnectors: true` + `deniedMcpServers` block 10 noisy remote connectors (Canva, Figma, Gmail, Sentry, PostHog, Eraser, Excalidraw, Context7 web connector, Google Calendar, Google Drive).
- `disableArtifact: true`, `enableArtifact: false`, `autoMemoryEnabled: false`, `promptSuggestionEnabled: false`, `awaySummaryEnabled: false`, `fastMode: false`.
- `permissions.deny` blocks reading `node_modules/**`, `dist/**`, `*.min.js`, `*.min.css`, `*.map`, `*.lock`, `package-lock.json`, `pnpm-lock.yaml`, and disables unused tools (`NotebookEdit`, `Cron*`, `RemoteTrigger`, `PushNotification`, `DesignSync`, `Artifact*`).

## 5. Response & Instruction Compression (`caveman`, `ponytail`)

- **Claude Code & Codex plugins:** `caveman` (`CAVEMAN_DEFAULT_MODE: "ultra"`) and `ponytail` (`PONYTAIL_DEFAULT_MODE: "ultra"`) compress assistant prose and intermediate narration.
- **Global rules reply contract (`rules/AGENTS.md`):** Answer first in plain language (3-6 short lines), no filler, hype, repetition, or unasked recaps.
- **`caveman-compress` skill:** Compresses bloated `CLAUDE.md`, `AGENTS.md`, or memory files without losing rules.
- **Clarity floor:** Compression never overrides security clarity, uncertainty caveats, file paths, or verification evidence.

## 6. Off-Context Code Intelligence & Research

Instead of reading whole files or pasting web docs into context:

- **AI Workflow V3 (`Taki7980/Ai-workflow-V3`):** Go-first control plane and MCP server (`brief`, `context`, `route`, `search`, `compress`, `verify`, `memory`, `replay`) configured globally for `shared-context` (`--root ~/.agents/shared-context mcp`) and per project via `.mcp.json` in repos with `ai-workspace/`. Uses deterministic lane/risk routing, BM25 + file-level + git change-history symbol ranking, hard context budgets, one-line `co_changed_files` reminders, and `compress` output bounding to return targeted symbol windows instead of wide file dumps.
- **Code Review Graph (`code-review-graph` / CRG):** Persistent incremental Tree-sitter AST knowledge graph (`build`, `update`, `query callers_of/callees_of/tests_for`, `impact`, `detect-changes`, `dead-code`; skill at `skills-archive/hermes/code-review-graph/SKILL.md`). Replaces recursive greps and multi-file reads for dependency/caller/impact lookup, and integrates directly into AI Workflow V3 via `ai-workflow graph sync` (with freshness checks so stale graphs are rejected).
- **`codegraph` MCP (`@colbymchenry/codegraph`):** Lightweight symbol-definition and caller MCP server configured across Claude Code, Codex, and OpenCode.
- **Shared memory (`memory/` + `shared-context` MCP):**
  - `memory/memory-recall.js`: Deterministic `UserPromptSubmit` hook scoring `memory.jsonl` against prompt terms + project folder name, capped at `MAX_CHARS = 1200` (0 LLM calls, 0 tokens if nothing matches).
  - `memory/memory-capture.js`: Background `SessionEnd`/`PreCompact` worker using free OpenCode models (`deepseek-v4.1-flash-free`, `glm-5.3-flash-free`) to distill at most 10 durable facts (costs 0 primary subscription tokens).
  - `memory/memory-guard.js`: Pre-write regex secret filter blocking tokens, keys, passwords, and credential URLs before they enter `memory.jsonl`.
- **NotebookLM CLI wrapper (`skills/notebooklm/scripts/nlm_ask.py`):** Offloads 1-hour videos, large PDFs, and multi-URL research to Google NotebookLM and strips 50 KB+ cited passages down to ~1-2k token answers. Uses CLI instead of `notebooklm-mcp` so dozens of tool schemas are not loaded every session.

## 7. Model/Effort Tiering & Observability

- **Tiered defaults (`configs/claude/settings.json`, `configs/codex/config.toml`):**
  - `CLAUDE_CODE_SUBAGENT_MODEL: "sonnet"` delegates routine subagent work away from Opus.
  - Explicit `modelSettings` effort levels (`medium` / `low`) + Codex `model_reasoning_effort = "medium"`.
  - Free OpenCode models (`glm-5.3-flash-free`, `deepseek-v4.1-flash-free`) for bounded low-risk tasks and background memory distillation.
- **Live usage visibility:**
  - `hooks/claude/statusline.js` + `hooks/claude/caveman-statusline.ps1` show model, effort, context bar/tokens, 5h/7d rate-limit windows, prompt cache hit ratio, and cost.
  - Codex `[tui].status_line` surfaces context used, token count, and 5h/weekly limits.
  - T3 Code `threadDetailsUsageEnabled: true` + `mod+u` usage dashboard.
- **Token auditing (`scripts/token-audit.js`):** Run `node ~/.agents/scripts/token-audit.js [days]` to inspect Claude Code transcripts for cache rewrites (idle expiry, compaction, mid-thread model/config changes) and top token-consuming tool results.
