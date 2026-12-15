---
name: git-worktrees-stacked-prs
description: Manage parallel checkouts with git worktree and coordinate dependent stacked pull requests (--onto rebases, --update-refs, --force-with-lease, PR base retargeting, and safe worktree cleanup). Use for parallel branches or stacked PRs.
---

# Git Worktrees & Stacked PRs

Run parallel tasks cleanly in isolated worktrees without stashing/switching branches, and keep stacked PRs small, bisectable, and easy to rebase as lower layers merge.

## 1. Isolated Parallel Work with `git worktree`
- Keep each concurrent feature, review, or hotfix in its own worktree directory outside the main checkout (e.g., sibling folder `../repo-wt-auth`) so `HEAD`, build artifacts, and untracked files never collide.
- Never check out the same branch in two worktrees simultaneously (Git forbids it; create a dedicated branch per worktree).
- Safe creation and cleanup workflow:

```bash
git fetch origin main
git worktree add -b feat/auth-core ../repo-wt-auth origin/main
# ... work, test, commit inside ../repo-wt-auth ...
git worktree remove ../repo-wt-auth
git worktree prune
```

## 2. Managing Stacked PRs
- Keep each PR in a stack small and single-purpose: `main` <- `pr-1-schema` <- `pr-2-api` <- `pr-3-ui`.
- **Target the parent branch as the PR base** (e.g., `pr-2-api` targets `pr-1-schema` on GitHub) so reviewers only see the incremental diff for layer 2.
- Use Git 2.38+ **`git rebase --update-refs`** from the top branch (`pr-3-ui`) to restack the entire chain onto updated `origin/main` in one pass:

```bash
git fetch origin main
git checkout pr-3-ui
git rebase --update-refs origin/main
```

- When layer 1 (`pr-1-schema`) squash-merges into `main`:
  1. Retarget `pr-2-api` base to `main` (before or immediately after rebase so old commits don't pollute the PR).
  2. Transplant `pr-2-api` cleanly past the squashed commits: `git rebase --onto origin/main <old-pr-1-tip> pr-2-api`.
  3. Push updated stack branches with **`git push --force-with-lease`** (never raw `--force`).

## Pitfalls
- **Shared untracked `.env` / dependencies**: new worktrees do not copy untracked `.env` files or `node_modules`/`.venv`; install/link per worktree and avoid mutating shared global ports or DB files concurrently.
- **Dirty worktree removal**: `git worktree remove` refuses if uncommitted changes exist — inspect `git status` before cleaning up instead of blindly passing `--force`.
- **Plain `git rebase main` after parent squash-merge**: replaying already-squashed parent commits causes spurious conflicts; always use `git rebase --onto origin/main <old-parent-tip> <child-branch>`.
- **Deleting a worktree directory manually (`rm -rf`)**: leaves stale metadata in `.git/worktrees/`; always use `git worktree remove <path>` (or `git worktree prune` if already deleted).

## Verification
- Confirm worktree state with `git worktree list` (no `prunable` or missing paths) and `git status` in each active worktree.
- Verify each stacked branch diff (`git diff <base>..HEAD --stat`) contains only its intended layer's commits before pushing with `--force-with-lease`.
