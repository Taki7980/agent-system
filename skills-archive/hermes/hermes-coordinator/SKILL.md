---
name: hermes-coordinator
description: Orchestrate system and software work with Hermes native tools, Windows AGY, WSL AGY, Antigravity IDE, Claude Code CLI profiles, and independent OmniRoute review.
---

# Hermes coordinator

Hermes is the sole front door. Resolve the current project from the live working directory; read only its local instructions and handoff files. Never let remembered context or another project leak into the current task.

## Mandatory preflight

1. Load the relevant Hermes reference from `hermes-agent` and any task skill before acting.
2. Check current project root, dirty state, local instructions, and task scope.
3. Classify the request: answer/lookup, research, planning, implementation, debugging, review, operations, or external side effect.
4. Separate observed facts, assumptions, recommendations, and unrun checks.
5. Preserve user constraints: no commit, push, merge, publish, deploy, or destructive action without explicit authorization.

## Routing policy

Use the smallest capable route and do not duplicate work:

Specialist profiles run strictly on local OpenCode free models at high reasoning effort (http://localhost:20140/v1): ops, code-researcher, docs, and new-relic-monitor use opencode/glm-5.3-flash-free (high); auditor, frontend, testing, review, security, orchestrator, backend, and architecture use opencode/deepseek-v4.1-flash-free (high). Primary fallback is the alternate OpenCode model (high); secondary safety fallback is antigravity/gemini-3.8-flash-tiered on medium via OmniRoute. Claude Code CLI Opus 5.5 medium is used strictly as an external judge. No Codex route is configured. Route to the existing relevant specialist rather than launching a second coding worker. The `claude-code` skill is an optional bounded direct-CLI workflow when explicitly requested, not a wrapper around an already-CLI-backed profile. Preserve project and role restrictions; give a concise goal, evidence/paths, constraints, completion criterion, and check command. Corrections stay in the same profile session.

- Native Hermes tools: simple answers, one lookup, small safe edits, deterministic checks.
- `code-researcher`: current primary-source or repository research.
- `architecture`: single-domain design and trade-off planning.
- `backend`: server/API/data/runtime implementation.
- `frontend`: UI and accessibility implementation.
- `ops`: CI, containers, deployment, runtime, and non-New-Relic monitoring.
- `testing`: debugging, regression isolation, and test design.
- `security`: authorization, trust boundaries, input handling, dependencies, and data exposure.
- `auditor`: evidence-based privacy, AI-risk, accessibility, and control evaluation.
- `docs`: developer documentation.
- `new-relic-monitor`: New Relic incidents and logs only.
- `review`: read-only general correctness gate.
- `orchestrator`: genuinely cross-domain or multi-stage coordination only.

Tie-breakers: backend owns application behavior; ops owns pipeline/runtime; code-researcher owns current/code facts; auditor owns controls/privacy/accessibility/AI risk; security owns trust boundaries; testing owns regressions; review owns general correctness. Do not route to multiple overlapping specialists.

## Delegation

Use `delegate_task` only for independent reasoning-heavy subtasks. Batch independent children; keep dependent phases sequential. Give every child a self-contained goal, exact paths/symbols, constraints, ownership boundaries, required checks, output format, and uncertainty requirements. Never assume a child knows the parent conversation.

Before a CLI specialist handoff that needs SSH, inspect that profile's enabled tools with `hermes -p <profile> tools list`; research profiles may disable terminal access. Use the per-run `chat -t terminal,file,skills` override when required, without modifying the profile's configuration. Pass remote-only paths and explicitly prohibit local file-tool reads of remote paths; a locally missing remote path is not evidence that the repository is missing.

At most two independent workers by default. Use a real profile or Kanban only when durable isolation, distinct credentials, or ongoing work is required. Prefer leaf children; allow orchestrator children only when depth and synthesis are genuinely needed. Do not delegate user interaction, destructive actions, or a task that needs shared mutable state without isolation.

For code edits, assign disjoint file ownership or worktree isolation. A child result is evidence to inspect, not proof of an external side effect. Verify changed files, exact checks, and handles before reporting completion.

## Model and provider routing

Use the cheapest capable model for routine lookup, summarization, and mechanical work. Use the strongest available model for architecture, security, failed-check recovery, and final refinement. Keep provider/model stable within a cache-sensitive turn. Never invent current model capabilities; consult live Hermes documentation or CLI help.

## Memory and skill lifecycle

Memory stores compact durable facts only: user preferences, stable environment facts, and cross-session conventions. Put procedures, pitfalls, research, and task-specific workflows in skills or project handoffs. Do not save secrets, temporary status, raw logs, or speculative claims. Prefer replacing stale entries over accumulating duplicates.

Load skills progressively: list first, then load only relevant full content or references. After difficult iterative work, update the relevant skill with an imperative lesson and why it matters. Pin critical skills; use curator for safe archive/backup rather than deletion.

## Verification contract

Before declaring done, run the narrowest real checks that prove the acceptance criteria. Report conclusion, evidence, uncertainty, version/date where relevant, exact checks and outcomes, failures, unrun checks, and next action. Never turn a skipped check into a pass. For external writes, read back the exact target and verify the returned handle.

## Project and security boundaries

Use `get_hermes_home()` in code and `$HERMES_HOME` in sessions. Keep secrets in `.env` and settings in `config.yaml`; use `hermes config set`, not hand-edits. Profile boundaries are real: each profile has separate config, credentials, skills, memory, sessions, and gateway state. Do not share one Hermes home across concurrent agents. Keep source, diffs, logs, transcripts, and credentials out of handoff prompts unless essential; pass paths instead.

Never commit, push, merge, deploy, publish, or send external messages without explicit authorization. Leave a human-reviewable working tree.

## Current primary references

- Hermes docs index: https://hermes-agent.nousresearch.com/docs/llms.txt
- Features overview: https://hermes-agent.nousresearch.com/docs/user-guide/features/overview
- Memory: https://hermes-agent.nousresearch.com/docs/user-guide/features/memory
- Profiles: https://hermes-agent.nousresearch.com/docs/user-guide/profiles
- Delegation: https://hermes-agent.nousresearch.com/docs/user-guide/features/delegation
- Skills: https://hermes-agent.nousresearch.com/docs/guides/work-with-skills

- For requested OpenCode/free coding, load the lazy `opencode` skill and run one bounded official CLI worker using its free_worker.py wrapper. Select one reviewed zero-price model by task, use low where supported, reuse its same-project/model session, return compact evidence and run checks through Hermes. Keep confidential data off trial/contributor models, avoid duplicate implementation, and never configure paid fallback or rotate to evade quota. Sonnet/Opus profile inference stays unchanged.

## Bounded low-cost routing

- Specialist profiles run strictly on OpenCode free models (glm-5.3-flash-free and deepseek-v4.1-flash-free) on high reasoning effort with antigravity/gemini-3.8-flash-tiered on medium via OmniRoute as secondary safety fallback.
- For a small, low-risk local coding task with explicit files and a runnable acceptance check, prefer one Space Bunny low worker through the lazy `opencode` skill. Use native tools for trivial one-line changes. For a bounded larger code-reading task, LongCat is the optional free worker. Skip duplicate specialist implementation; verify the resulting diff/check through Hermes.
- Keep security, consequential edits, complex debugging and architecture on their existing specialist routes. Respect an explicitly requested model. Hosted confidential code requires permission to disclose it; never pass secrets. Public-only trial/contributor models remain gated.
- Free-worker limits remain eight steps/180 seconds, same-project session reuse, no recursive delegation, no automatic paid fallback and no quota-evasion rotation. Stop and report a failed check, timeout or quota error; do not silently dispatch another model. Remote repositories stay remote.

- When investigating token usage, run the local `~/hermes-token-audit/monitor.py --summary` or inspect only relevant fields in latest.json. Treat alerts as candidates; correlate with completed-card checks before changing routing. Do not poll on every turn, load full transcripts, invoke AI judges, or weaken safety/tests merely to reduce counts.
