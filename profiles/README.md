# Specialist Role Profiles

Fifteen reusable role contracts extracted from the multi-agent orchestration architecture. Each file defines bounded scope, model-tier intent, assigned skills, and output/verification contracts so any subagent starts with clear authority limits and zero prompt bloat.

## Profiles

| Profile | Role | Primary Ownership |
| --- | --- | --- |
| [`root-router.md`](./root-router.md) | Public router & final verifier | Decides direct vs 1 specialist vs orchestrator; enforces test-gated completion |
| [`orchestrator.md`](./orchestrator.md) | Multi-stage coordinator | Decomposes cross-domain plans into isolated worker briefs (`GOAL/FILES/DO/DONE WHEN`) |
| [`planner.md`](./planner.md) | Execution planner | Breaks goals into ordered, dependency-aware steps before edits |
| [`coordinator.md`](./coordinator.md) | Bounded task dispatcher | Lightweight coordination rules |
| [`architecture.md`](./architecture.md) | Systems & domain architect | Module boundaries, interfaces, trade-offs before implementation |
| [`backend.md`](./backend.md) | Server / API / DB engineer | Backend business logic, schemas, persistence, contracts |
| [`frontend.md`](./frontend.md) | UI & accessibility engineer | Components, layout, responsive behavior, WCAG compliance |
| [`testing.md`](./testing.md) | Independent test & debug specialist | Reproducing bugs, writing independent unit/regression tests (happy, edge, failure) |
| [`code-researcher.md`](./code-researcher.md) | Primary-source researcher | Verifying external library APIs, versions, CLI flags against dated official docs |
| [`review.md`](./review.md) | Read-only code reviewer | Correctness, regression risk, caller impact, and simplicity (never edits files) |
| [`security.md`](./security.md) | Read-only security specialist | Trust boundaries, auth, input validation, dependency/secret exposure |
| [`auditor.md`](./auditor.md) | Compliance & risk auditor | Evidence-based privacy, accessibility, AI-risk, and control checks |
| [`ops.md`](./ops.md) | Runtime & CI/CD engineer | Build pipelines, containers, environment config, health checks |
| [`docs.md`](./docs.md) | Technical writer | Developer docs, concise verification reports, runbooks |
| [`judge.md`](./judge.md) | Binding final evaluator | Adversarial verification against actual code diffs and test output (`APPROVED` / `REVISE` / `REJECTED`) |

## How to Use Them

- **T3 Code (`delegate_task`)**: Reference or inline the relevant profile's boundaries and output contract in your `task` prompt when spinning up specialized delegates (e.g., `review`, `testing`, `code-researcher`).
- **OpenCode (`configs/opencode/opencode.jsonc`)**: The `agent.codex` definition mirrors `review.md` with read-only permissions (`"edit": "deny"`). Add additional agents under `agent` referencing these contracts.
- **Claude Code / Codex Subagents**: Pass the profile file path in the subagent's prompt or copy its constraints into `~/.claude/agents/<role>.md`.
- **Hermes Agent**: Place or symlink into your Hermes profile directory if using multi-profile routing.
