@~/.agents/AGENTS.md

# Claude Code only

- Honor an explicit model/effort request. Use bounded steps, concrete evidence and focused checks. Avoid switching model/effort within a task.
- Project-scoped facts go to the per-project `ai-workflow` MCP; personal cross-tool facts go to `shared-context`.
- Prompting examples, on demand only: ~/.agents/skills-archive/hermes/claude-code/references/prompting.md
- Never claim done without a feedback loop (types, tests, lint, or running it). In reports, mark anything not checked as unverified.
- Repeated agent mistake: fix it with a lint rule, type, hook or script, not a new prose rule. Tests must check behavior, never restate the implementation (no tautological tests).
- New task: `/clear` (or new thread). Near ~120k tokens or work moving to another agent/machine: `/handoff`. `/compact` sparingly.
- Plans: extremely concise, sacrifice grammar; end with a list of unresolved questions, if any.

## Compact instructions
Preserve the active goal, exact project/machine, constraints, changed paths, decisions, verification outcomes, unresolved failures, blockers and next action. Drop repeated narration and raw logs; keep detailed logs on disk and link them. Never drop safety requirements. Start a fresh session (/clear) for unrelated work; resume the exact session for corrections.

## Git safety
`includeGitInstructions` is off to save ~1.5k tokens per request; these lines replace it. Never change git config. Never use `--force`, `reset --hard`, `checkout .`, `restore .`, `clean -f`, `branch -D`, `--no-verify` or `--amend` unless asked; after a failed pre-commit hook, fix, re-stage and make a new commit. Stage files by name, not `git add -A`. Never commit secrets. Use `gh` for GitHub; `file-pr` and `caveman-commit` skills give PR/commit format.
