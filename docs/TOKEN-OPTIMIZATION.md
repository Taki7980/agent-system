# Token Optimization Architecture

This setup cuts token waste across prompt overhead, tool output, research ingestion, turn round-trips, and response verbosity without deleting signal or weakening verification.

## 1. On-Demand Skill Discovery (`router/skill-router.js` v5 + Claude `skillOverrides` + Multi-Provider Linking)

Startup cost depends on the host. A catalog can include skill names, paths and descriptions before the agent opens a single instruction file. Keep the catalog small and load the original instructions only when needed.

The [Codex configuration reference](https://developers.openai.com/codex/config-reference/) documents the skill catalog budget. [Claude Code](https://code.claude.com/docs/en/how-claude-code-works) also distinguishes discovery metadata from loaded instructions. [SkillsBench](https://arxiv.org/abs/2602.12670) evaluates skill quality on 86 tasks. Use task-level checks alongside token measurements.

For the ten TStack slash commands on Windows, the previous router hints totaled 340 tokens with the o200k_base tokenizer. The shorter hints totaled 190 tokens with identical paths. This measures only the injected hints. Model instructions, tools, history, native listings and skill bodies have separate costs. Run `node ~/.agents/scripts/token-audit.js --env` for the configured budget and estimated metadata size. Use provider usage reports to measure actual requests.

- **Claude Code (`configs/claude/settings.json` + `link-agents`):**
  - `skillListingMaxDescChars: 120` caps any remaining description length.
  - `disableBundledSkills: true` stops built-in skill catalogs from loading.
  - `skillOverrides` marks all 591 library skills as `user-invocable-only` (`unhiddenLibSkills=0`), automatically kept in sync by `link-agents.ps1` / `link-agents.sh` and `install.mjs`, while linking all library skills (skipping only enabled native plugin & synced duplicates).
- **Codex (`configs/codex/config.toml` + `link-agents`):**
  - The installer sets `[skills] max_context_tokens = 128` for the automatic catalog when the template supplies the skills section. Existing user sections take precedence. A shortened listing can omit names. Use the router or the index for complete discovery.
  - `link-agents.ps1`, `link-agents.sh`, and `install.mjs` remove any legacy `# BEGIN MANAGED SKILLS` disabled block so all 591 library skills stay directly accessible in Codex & T3 Code, while the `UserPromptSubmit` hook routes the exact skill(s) per prompt.
- **OpenCode (`hooks/opencode/skill-router.ts`):**
  - Rewrites `skill` tool description to point directly to `~/.agents/skills/<name>/SKILL.md` and injects matched skills per prompt via `chat.message`.
- **Antigravity (`configs/gemini/plugins/dev-efficiency/` + `link-agents`):**
  - `PreInvocation` checks every input. It skips repeated hints for unchanged input within the same conversation and agent. Without a conversation ID, it prioritizes availability and may repeat a hint.
  - T3 profiles use short discovery entries in `~/.t3/skill-index` for selected document, image and OpenAI skills. Each points to the original instructions and assets. Conflicting names keep their original registrations. The local manifest tracks generated entries for the next sync. The 500-token goal covers only managed listings. Built-in skills, tool schemas, system instructions and task history have separate costs.
  - Managed library links are detached after a hook check and router probe. Link targets are recorded under `~/.agents/backups/antigravity-links-*.json`. Native slash autocomplete can omit library names. Use `use /ast-grep` or look up the exact path via `node ~/.agents/scripts/skill-router.js --query /ast-grep`. To restore native listing, recreate the recorded directory links in order while their paths are vacant. Re-running sync migrates them again.
- **Unified skill library (`skills/<folder>`, 591 skills):**
  - All 591 unified skills are installed to `~/.agents/skills/<folder>` (pass `--skip-skills` to `install.mjs` to omit them), with direct router activation or manual lookup in `skills/INDEX.md`. Search the index for the relevant name instead of sending the entire index to a model.
- **Dynamic per-prompt injection (`router/skill-router.js` v5):**
  - Indexes `~/.agents/skills`, extra provider roots (explicit-only), and workspace overrides in a fast-stat/TTL-cached `index-v5.json` with precomputed BM25 stats; strips code blocks/stack traces/negations, filters pure definitional questions, guards generic single-word names against false positives, deduplicates conflict groups, applies workspace repo boosts, and injects at most `MAX = 2` automatic skill pointers per prompt (**0 tokens** on trivial prompts; explicit mentions bypass `MAX = 2`).

## 2. Shell Output Compression (`rtk-ai/rtk`)

Long test logs, git diffs, directory trees, and build output are one of the largest sources of context bloat.

- **Claude Code (`PreToolUse`):** `rtk hook --ultra-compact claude` rewrites `Bash` calls and filtered `PowerShell` commands (`git`, `gh`, `go`, `npm`, `npx`, `pnpm`, `cargo`, `docker`, `pytest`, `cat`).
- **Codex (`PreToolUse`):** `rtk hook codex` intercepts `^Bash$`.
- **Antigravity (`scripts/rtk-antigravity-hook.js`):** Windows-safe `PreToolUse` wrapper on `run_command` that applies `rtk hook --ultra-compact antigravity` strictly to single allowlisted CLI commands while passing through piped/chained commands and PowerShell cmdlets untouched.
- **OpenCode (`hooks/opencode/rtk.ts`):** Windows-safe `tool.execute.before` plugin skipping multi-command chains and POSIX commands (`ls/grep/wc/tree/cat/find/head/tail`) that fail in PowerShell.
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
  - Configure `autoCompactWindow: 100000` in Claude `modelSettings` and `idleCompaction: "onReturn"` in T3 Code (`configs/t3-code/settings.json`).
  - Avoid automatic micro-compaction loops that rewrite early history and break prefix caches.
- **Compact handoffs:** When compacting or reaching ~100k tokens (`/handoff`), preserve only goal, project/machine, constraints, changed paths, decisions, verification results, blockers, and next action. Keep bulky logs on disk and pass paths.

## 4. System-Prompt Bloat Removal

Every unused feature enabled by default adds recurring tokens on every turn:

- `includeGitInstructions: false` in `configs/claude/settings.json` removes Claude Code's built-in ~1.5k-token git instructions per request, replaced by a compact 1-line Git safety section in `rules/CLAUDE.md`.
- `disableClaudeAiConnectors: true` + `deniedMcpServers` block 10 noisy remote connectors (Canva, Figma, Gmail, Sentry, PostHog, Eraser, Excalidraw, Context7 web connector, Google Calendar, Google Drive).
- `disableArtifact: true`, `enableArtifact: false`, `autoMemoryEnabled: false`, `promptSuggestionEnabled: false`, `awaySummaryEnabled: false`, `fastMode: false`.
- `permissions.deny` blocks reading `node_modules/**`, `dist/**`, `*.min.js`, `*.min.css`, `*.map`, `*.lock`, `package-lock.json`, `pnpm-lock.yaml`, and disables unused tools (`NotebookEdit`, `Cron*`, `RemoteTrigger`, `PushNotification`, `DesignSync`, `Artifact*`).

## 5. Lean Reply Contract & Minimal Plugin Overhead

- **Plain technical English, zero AI slop (`rules/AGENTS.md`):** Result/next action first in plain technical English, 3â€“6 crisp lines by default, silent between routine calls, no filler, recaps, or broken-grammar mode chatter.
- **Lean plugin defaults:** Only language servers (`typescript-lsp`, `gopls-lsp`) and Antigravity's `dev-efficiency` plugin are enabled by default; optional prose/skill plugins (`caveman`, `ponytail`, `humanizer`, `i-have-adhd`) stay disabled unless explicitly enabled so they do not inflate baseline system prompts.
- **Clarity floor:** Brevity never overrides security clarity, uncertainty caveats, file paths, symbols, errors, or verification evidence.

## 6. Off-Context Code Intelligence & Research

Instead of reading whole files or pasting web docs into context:

- **AI Workflow V3 (`Taki7980/Ai-workflow-V3`):** Go-first control plane and MCP server (`brief`, `context`, `route`, `search`, `compress`, `verify`, `memory`, `replay`) configured globally for `shared-context` (`--root ~/.agents/shared-context mcp`) and per project via `.mcp.json` in repos with `ai-workspace/`. Uses deterministic lane/risk routing, BM25 + file-level + git change-history symbol ranking, hard context budgets, one-line `co_changed_files` reminders, and `compress` output bounding to return targeted symbol windows instead of wide file dumps.
- **Code Review Graph (`code-review-graph` / CRG):** Persistent incremental Tree-sitter AST knowledge graph (`build`, `update`, `query callers_of/callees_of/tests_for`, `impact`, `detect-changes`, `dead-code`; skill at `skills/code-review-graph/SKILL.md`). Replaces recursive greps and multi-file reads for dependency/caller/impact lookup, and integrates directly into AI Workflow V3 via `ai-workflow graph sync` (with freshness checks so stale graphs are rejected).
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
- **Token & environment auditing (`scripts/token-audit.js`):**
  - `node ~/.agents/scripts/token-audit.js --env`: Audits `AGENTS.md` sync across Claude/Codex/OpenCode/Antigravity, raw frontmatter token savings, unhidden Claude/Codex skills, active plugins, and MCP servers.
  - `node ~/.agents/scripts/token-audit.js [days]`: Scans Claude Code transcripts for cache rewrites (idle expiry, compaction, mid-thread model/config changes) and top token-consuming tool results.

## T3 usage and handoffs

Run `node ~/.agents/scripts/usage.mjs` for the newest local T3 usage snapshot. The table separates uncached input, cache reads, cache creation and output. Never add overlapping snapshots. Missing providers have no observations for that range. Add `--first` to independently sample all available local Codex and Claude JSONL sessions and OpenCode SQLite sessions (Node with node:sqlite). Medians include the prompt and any restored history. For T3 Antigravity, the local v1 usage cache supplies the earliest timestamped request per conversation database (kind 2), excluding duplicate rollups, empty databases and standalone CLI data. Profile numbers follow sorted profile paths. This is an inferred cache format. A stale snapshot cannot establish post-update savings. The script prints counts only and writes no transcripts.

Use `node ~/.agents/scripts/context.mjs page FILE [byte-offset]` for a bounded excerpt from a stable UTF-8 file. The first line gives `next=N` or `end`. Pass N as the next offset only when needed. The output is at most 500 UTF-8 bytes including the header. This bounds the excerpt for byte-level tokenizers, excluding tool envelopes. For full-file reads use the native reader to avoid repeated call overhead.

T3 Antigravity profiles use a narrow command hook for bare `git status`. It hides Git advice and preserves status details. Commands with arguments and pipelines pass through unchanged.

Use `node ~/.agents/scripts/context.mjs logs` on a repetitive human-readable log stream. It folds adjacent identical blocks of 1–32 lines when the marker saves space. Counts refer to original lines. One leading backslash escapes literal markers and lines starting with a backslash. Processing uses batches of up to 256 lines or roughly 256 Ki characters. Line endings normalize to LF. Keep the producer exit status separately and use raw output for machine parsing. Avoid duplicate filtering after RTK.

For a single task, pipe ordered JSON lines to `node ~/.agents/scripts/context.mjs brief` for a fresh agent or compaction. Use `delta` for a continuing agent with the same baseline. Each patch replaces only supplied fields. Use null to explicitly clear a resolved item. Include only scoped facts and file references. Keep credentials, transcripts and unrelated project data out. The helper stores nothing, so supply the baseline again on a new invocation and forward only new changes to continuing agents.

```jsonl
{"goal":"Fix routing","scope":"router/","decisions":["Keep aliases"],"evidence":["tests/catalog.test.mjs"],"errors":["Alias missing"],"next":"Check index"}
{"errors":null,"next":"Run regression tests"}
```

Keep stable shared rules before changing task data for [prefix caching](https://developers.openai.com/api/docs/guides/prompt-caching). Cache hits can reduce billing while still occupying context. [Claude tool search](https://code.claude.com/docs/en/mcp) uses a 1% threshold on compatible deployments. [Codex MCP configuration](https://learn.chatgpt.com/docs/config-file/config-reference) omits the two managed servers from direct listing while retaining deferred discovery and code mode. Existing TOML sections and OpenCode configs can take precedence. OpenCode enables automatic compaction and pruning in the [configuration schema](https://opencode.ai/config.json). T3 controls its own system instructions, native summaries, and tool surfaces. The portable helpers run when invoked, and do not intercept provider traffic.
