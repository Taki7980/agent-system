# Developer preferences (load on demand)

Read only when choosing a stack, designing UI without an existing design system, or preparing a commit/PR. The current repository's choices always override this file.

## Developer
Replace with your name, GitHub handle, and personal notes. Values simple systems, understandable code and evidence-backed decisions.

## Stack defaults for new projects
- Frontend: TypeScript, React, Vite, Tailwind CSS; shadcn/ui when it fits.
- Larger apps: Zustand (shared client state), TanStack Query (server state), TanStack Start or the project's existing Next.js.
- Auth: Clerk or Better Auth, chosen against requirements.
- Validation: Zod or ArkType.
- Backend: the existing framework; Node.js + Express when it fits. REST unless a concrete need says otherwise.
- Data: PostgreSQL or MongoDB by access pattern; Prisma when appropriate.
- Package manager: pnpm for new projects; otherwise keep the existing one and its lockfile.
- No major-version upgrades or new libraries without a concrete reason.

## UI
- Dark mode, true black `#000` background, white primary text, information-dense layouts, minimal copy.
- No decorative card/pill chrome, gratuitous gradients, shadows or animations. No continuously repainting effects (shimmer, pulse, spinner loops).
- Semantic HTML, keyboard support, visible focus, accessible labels. Never signal status by color alone.
- Cover loading, empty, error and success states where they matter.
- No em dashes in UI copy or docs.
- For non-trivial UI, when a design-preview workflow exists, show several static mockups and wait for a pick before building.

## Commits and PRs (only when the user asks for them)
- Follow the repository's commit/PR conventions and PR template; check required CI first.
- PR description: problem, solution, key implementation notes, verification actually run.
- Mention the model/harness only when known.
- When addressing review or CI feedback, verify each finding against current code and the latest run; dismiss false positives with evidence.

## Machine & tooling (on demand)
- Sync rules/skills after editing `~/.agents/`: `pwsh -File ~/.agents/link-agents.ps1` (Windows) or `bash ~/.agents/link-agents.sh` (macOS/Linux).
- Skill router fallback: `node ~/.agents/scripts/skill-router.js --query "<task>"`.
- Repetitive logs, bounded file pages, and incremental agent handoffs: `node ~/.agents/scripts/context.mjs --help`.
- RTK: use for noisy CLI output; `rtk proxy <cmd>` for parseable output; skip `rtk ls/grep/wc/tree` in PowerShell.
- `shared-context` MCP (`~/.agents/shared-context`): on personal work, run `memory_search` once; after verified decision/fix/preference, `memory_add` one compact personal fact (never work data, secrets, logs, or TODOs).
- Repos with `ai-workspace/`: prefer per-project `ai-workflow` (V3) MCP (`brief`/`context`/`search`/`compress`); when `code-review-graph` is available, use `ai-workflow graph sync` and `code-review-graph query`/`impact`.
