# Hermes skills and reliability audit — 2026-10-02

Research and verification performed on 2 October 2026, Asia/Kolkata. This is an audit of the installed personal-PC Hermes, not the work laptop or a benchmark of arbitrary software projects.

## Added: one focused skill

Installed Vercel's `vercel-react-best-practices` using Hermes's native Skills Hub into the frontend profile only. Upstream commit: `063bee94c3f4df8453406c830b0a7df0f2860278`. Hermes safety scanner allowed the install; structural flags concerned its many reference files and compiled AGENTS.md. Installed content is Markdown/JSON, with no executable Python, JavaScript, shell or PowerShell scripts. A scanner pass is not a guarantee that every recommendation fits a project.

The missing capability was specific React/Next.js performance guidance, complementing existing frontend design skills. The overview contains 70 rules, including async waterfalls, bundles, server/client boundaries and rendering. Frontend SOUL requires verifying the actual framework/version first, loading selected rule files on demand, and preserving behavior, accessibility and existing dependencies. No preloading the compiled AGENTS.md and no speculative cache/memoization/package changes.

Native discovery verified frontend's visible skill count increased from 55 to 56. The default profile remains 277; the added skill is absent from all 12 other profile indexes. Lazy skill loading remains enabled in all 13 configurations. This limits extra context to one frontend index entry until the skill is needed; it does not demonstrate a measured percentage of inference-token savings.

Source: https://github.com/vercel-labs/agent-skills/tree/063bee94c3f4df8453406c830b0a7df0f2860278/skills/react-best-practices
Hermes native progressive disclosure: https://hermes-agent.nousresearch.com/docs/user-guide/features/skills

## Reused or skipped

- Debugging, testing, documentation, security and source-grounded citations already have installed coverage. Grounded-citations is already discoverable by research/docs profiles; no duplicate copy or universal citation ledger requirement was added.
- Anthropic webapp-testing was reviewed but not installed: it introduces a Python/Playwright workflow where existing profile controls reserve browser validation for the coordinator. Add only for an actual project with that test stack and a concrete testing gap. Source: https://github.com/anthropics/skills/tree/main/skills/webapp-testing
- Code-review-graph was not enabled: new indexing/dependency work needs a demonstrated large-repository benefit.
- Broad packs and automatic model routers were skipped: existing workflows overlap, and routing changes would conflict with the explicit model assignments.
- No skill-catalog purge: broad research capabilities remain discoverable. No new permanent service, npm dependency or core Hermes source change.

## Fixed reliability problems

1. The explicit ddgs search backend was unavailable because its optional package was absent. Changed only default, new-relic-monitor and orchestrator's explicit search backend to the already installed Firecrawl provider. Native keyless search returned two official Hermes documentation URLs; no new API key or package was added.
2. The Claude CLI bridge now normalizes object-form tool arguments to valid JSON and rejects malformed tool envelopes instead of silently dropping them. It also reports unsupported image/document content explicitly rather than silently discarding it. The text bridge is not a vision interface; use a capable assigned route for such tasks.
3. Both Opus profiles retain identical tested bridge code and low effort. The setup helper now preserves the corrected source if rerun. Real backend read_file smoke session: `20261002_073301_bd1648`, exact fixture response `HERMES_ROUTING_OK_7F42C9`.

## Verification and limits

Retained runnable checks under `~/.claude/backups/ponytail-20261002-063629/`: verify-skill-audit.py, verify-settings.py, verify-cli-provider.py and check-research.py. Configuration checks passed for all 13 profiles; bridge checks passed for both Opus profiles. Existing tool, safety, delegation, memory and coding-context settings were preserved. There are no active Codex inference routes. Subscription-backed CLI prompts still consume plan usage; fresh CLI processes resend bounded context, so there is no claim of zero usage or universal token savings.

Latest official Hermes release checked: v2026.9.24. The installed source already matches that release family and contains unrelated local edits; it was not upgraded. Source: https://github.com/NousResearch/hermes-agent/releases/tag/v2026.9.24

Hermes doctor returned exit 1. Remaining findings include npm audit vulnerabilities in the optional browser/web/TUI runtimes and an invalid direct GOOGLE_API_KEY. The validated Gemini inference routes use OmniRoute. Doctor's generic vendor/model-slug warning conflicts with the working router's prefixed model IDs; no automatic model rewrite was applied. These findings prevent an all-clean system-health claim. No npm audit fix was run against the dirty checkout.

The requested in-app Browser execution tool is unavailable in this session. Online research used the web tool; no in-app browser interaction or visual application QA was performed. Start a fresh Hermes conversation to pick up updated instructions and skill indexes. No arbitrary project, UI, performance or end-to-end engineering benchmark was claimed.
