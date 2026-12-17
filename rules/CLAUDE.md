@~/.agents/AGENTS.md

# Claude Code only
- Honor explicit model/effort requests; avoid switching mid-task.
- Tests assert observable behavior, never implementation details. Fix repeated mistakes with lint, types, hooks, or scripts.
- New task: `/clear` (or new thread). Near ~100k tokens or cross-agent/machine handoff: `/handoff`. Use `/compact` sparingly.
- Plans: concise technical specs; end with unresolved questions only if any exist.
- Compact: keep active goal, project/machine, constraints, changed paths, decisions, verification results, failures, blockers, next action, and safety rules; drop narration/raw logs (link log paths).
- Git (`includeGitInstructions` off): never change git config or run `--force`, `reset --hard`, `checkout .`, `restore .`, `clean -f`, `branch -D`, `--no-verify`, `--amend` unless asked. After failed pre-commit hook: fix, re-stage, new commit. Stage by name (not `git add -A`). Use `gh` for GitHub.
