---
name: opencode
description: Use one bounded OpenCode CLI worker with verified free Zen models.
version: 2.0.0-local
author: Hermes Agent; portable community adaptation
license: MIT
platforms: [windows]
metadata:
  hermes:
    tags: [Coding-Agent, OpenCode, Ponytail]
    related_skills: [hermes-agent, hermes-coordinator]
---

# OpenCode free worker

Hermes coordinates and verifies; the official OpenCode CLI performs one bounded task. Use when OpenCode/free coding is requested or a suitable bounded task benefits from conserving Claude quota. Do not repeat the worker's implementation. Backend and architecture keep Sonnet/Opus inference; never wrap every Hermes inference in OpenCode.

## Execute

```text
python ~/AppData/Local/hermes/skills/autonomous-ai-agents/opencode/scripts/free_worker.py list --project <absolute-project>
python ~/AppData/Local/hermes/skills/autonomous-ai-agents/opencode/scripts/free_worker.py run --project <absolute-project> --task-file <task-file> --task coding
```

Use `terminal` in the exact project. Prepare a short task file: goal, assigned files, evidence, constraints, completion criterion and check command. Read project instructions and dirty state first. Never use the home root, attach secrets or pass full transcripts.

- Read-only by default. Add `--edit` only for authorized implementation inside the assigned project. Shell approval remains required; Hermes runs scoped checks itself when the worker cannot.
- Only two models are allowed: DeepSeek V4.1 Flash Free and GLM-5.3 Flash Free, both on the high variant. `--task coding`: DeepSeek V4.1, then GLM-5.3. Every other `--task` (large, routine, review, reasoning): GLM-5.3, then DeepSeek V4.1.
- `--public-data` no longer changes model choice; only the two allowed models exist.
- `--model` accepts only `deepseek-v4.1-flash-free` or `glm-5.3-flash-free`.
- Effort is `high` by default (`--effort`); both models advertise low/high/max.
- Eight agent steps and 180 seconds by default; `--timeout` accepts 10–600 seconds for justified bounded work. A limit or denied tool is a blocker, not completion.
- For the same task, preserve project/model and pass the returned `--session <id>`. Cross-project/model and unknown sessions are rejected. New task/project → new session.
- No automatic retry or paid fallback. Report quota errors and stop; never rotate models/accounts to evade limits.

## Enforced controls

Refreshes the CLI catalog before inference; permits only reviewed active, tool-capable Zen models with explicit zero input/output/cache prices. Missing metadata or paid prices fail closed. Uses the real CLI, no HTTP spoofing or unsupported free-provider plugin.

Worker, title, summary and compaction inference are pinned to the same free model. Plugins and project OpenCode configuration are disabled for this subprocess; standalone settings stay untouched. Project AGENTS.md instructions still apply. Only Zen is enabled; sharing and delegation are disabled; inherited API keys are excluded; external-directory access is denied. These are agent controls, not an OS sandbox: inspect the resulting diff.

Returns compact text, step/token/cache totals, reported cost, tool errors and session ID. Raw tool logs and reasoning transcripts do not enter Hermes context. Local receipts contain only project/model/session metadata. Free prices and availability may change; token counts are not Claude plan consumption.

## Verify and stop

Inspect assigned files; run the relevant check through Hermes and report actual outcomes. Zero exit/code cost does not prove correctness. Resolve failed checks in the same worker session, without redoing passed work. No commits, pushes, deployments, publishing or messages without explicit authorization.

