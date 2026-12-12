@~/.agents/AGENTS.md

# Claude Code only

- Honor explicit model/effort requests; avoid switching model/effort mid-task.
- Tests must assert observable behavior, never mirror implementation (no tautological tests). Fix repeated mistakes with lint rules, types, hooks, or scripts.
- New task: `/clear` (or new thread). Near ~100k tokens or handing off across agents/machines: `/handoff`. Use `/compact` sparingly.
- Plans: concise technical specs; end with unresolved questions only if any exist.

## Compact instructions
Preserve: active goal, project/machine, constraints, changed paths, decisions, exact verification outcomes, failures, blockers, and next action. Drop narration and raw logs (link log paths on disk instead). Never drop safety rules.

## Git safety
`includeGitInstructions` is off (~1.5k token saving per request). Never change git config. Never use `--force`, `reset --hard`, `checkout .`, `restore .`, `clean -f`, `branch -D`, `--no-verify`, or `--amend` unless asked. After a failed pre-commit hook, fix, re-stage, and create a new commit. Stage files by name, not `git add -A`. Use `gh` for GitHub.
