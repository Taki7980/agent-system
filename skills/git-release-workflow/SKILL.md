---
name: git-release-workflow
description: Clean atomic commits, interactive rebase vs merge, git bisect regression hunting, SemVer and changelogs, feature flags for dark launches, canary rollouts, and rollbacks.
---

# Git & Release Workflow

Keep repository history bisectable, decouple deployments from feature releases, and prepare fast, verified rollbacks.

## 1. Branch & Commit Hygiene
- Never commit/push unless explicitly asked. When preparing commits/PRs, stage files explicitly by path (`git add <file>`); never `git add -A` if untracked scratch/env files may exist.
- Keep each commit **atomic and green**: one logical change that compiles and passes targeted checks so `git bisect` stays reliable.
- Follow Conventional Commits (`feat:`, `fix:`, `refactor:`, `chore:`, `docs:`) or the repository's existing commit style.
- **Rebase vs Merge**: rebase unpushed local feature branches cleanly onto `main` (`git rebase origin/main`); never rewrite history on shared/pushed branches unless explicitly authorized (`--force-with-lease`).

## 2. Debugging Regressions with `git bisect`
- When an issue appeared between a known good commit and `HEAD`:
  1. `git bisect start HEAD <good-rev>`
  2. Run a deterministic check script: `git bisect run <test-command>` (exit 0 = good, 1-124 = bad, 125 = skip unbuildable commit).
  3. Always `git bisect reset` when done.

## 3. Versioning, Releases & Safe Rollouts
- Follow **Semantic Versioning** (`MAJOR.MINOR.PATCH`): bump `MAJOR` only on breaking public API/contract changes; `MINOR` on backwards-compatible features; `PATCH` on backwards-compatible fixes.
- Generate/verify release notes from actual merged commits/PRs since the previous tag (`git log <prev-tag>..HEAD --oneline`), not memory.
- **Feature Flags & Dark Launches**: wrap risky or large user-facing changes behind a runtime flag with clean kill-switch fallback and a tracked cleanup task to remove stale flags once stable.
- **Staged / Canary Rollouts**: ship to internal/1-5% traffic -> monitor error rates, p95 latency, and saturation -> ramp to 25% -> 100%.
- **Rollback Plan**: verify the previous build/tag can be redeployed cleanly without breaking database reads (expand-contract schema compatibility).

## Verification
- Before PR/release: verify `git status` is clean, `git diff main...HEAD` contains no unintended edits or secrets, CI checks pass, and release tag/changelog match actual commits.
