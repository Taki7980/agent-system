# Hermes setup — 2 October 2026

Checked with live tools and current official sources at approximately 07:10 IST.
This is an on-demand reference; do not load it into every conversation.

## Model assignments

| Profile | Route | Effort |
| --- | --- | --- |
| backend | Official Claude Code CLI, claude-opus-4-6 | low |
| architecture | Official Claude Code CLI, claude-opus-4-8 | low |
| default/Kisuke, docs, ops, new-relic-monitor | OmniRoute, antigravity/gemini-3.7-flash-medium | medium |
| frontend, testing, code-researcher, auditor, review, security, orchestrator | OmniRoute, antigravity/gemini-3.1-pro-high | medium |

The Gemini model suffix is the explicit OmniRoute route; Hermes's effort setting
does not override a router's model-specific calibration. Pro routes are retained
for work where correctness matters more than a short answer; Flash handles routine
coordination and documentation/operations. These are tested available routes, not
a claim that every provider's catalog entry is currently usable.

Native utilities (compression, MCP processing, skills, approval, curation, Kanban
decomposition) use explicit OmniRoute Flash routes. Auxiliary review uses Pro.
All configured main, auxiliary, fallback, and MoA aggregator Codex routes were
replaced. Inactive model-menu entries are not inference assignments. CLI profiles
have no automatic model fallback. Other profiles use explicit Flash fallback;
no `auto/best-*` routing can silently choose an unwanted model.

## Changes

- Claude CLI 2.1.287 uses the existing claude.ai Pro login. Claude-only settings
  blank the ambient API key; the saved Windows key for other apps was preserved.
  Standalone Claude defaults to Sonnet, with prompt suggestions and fast mode off.
  Both requested Opus versions have explicit low-effort settings.
- Only backend and architecture have the local `claude-cli-subscription` provider.
  It reuses the audited community client via Hermes's existing create_client hook.
  No Hermes core changes or package dependencies were added. The CLI owns login;
  no subscription OAuth token is extracted or reused as an API credential.
- Local bridge fixes: Windows environment and UTF-8, assistant tool-call replay,
  low effort, one CLI turn per inference, cache-token accounting, and error/model
  mismatch checks. CLI-native tools and MCP are disabled in this transport;
  Hermes retains its tool loop, permissions, role boundaries, and history.
- Lazy skill loading and lean context compression now apply to every profile.
  Explicit retention/thresholds and existing tools/permissions were preserved.
  Automatic MoA fanout and auxiliary title generation are disabled.
- Root routing and the coordinator skill agree on the model split. Claude-backed
  profiles do not launch a duplicate Claude worker. Ponytail, focused verification,
  source-based documentation/research, and risk-based independent review are explicit.
- OmniRoute 3.8.50 was started from the existing installation at
  http://127.0.0.1:20128, bound to loopback only; no browser or tray was opened.
- Anthropic's official Opus 4.8 prompting markdown and short 2025 prompting PDF
  are saved next to this reference. A concise adaptation and token-saving guide
  are available here as prompting.md and token-savings.md.

## Evidence and limits

- Both requested Opus versions returned OK through the official CLI at low effort.
- Both Gemini routes returned OK through the live authenticated OmniRoute endpoint.
- Actual Hermes backend and architecture runs used read_file to retrieve a test
  fixture and returned its exact contents. These exercise the provider tool loop.
- Actual Hermes docs and security runs returned OK using their new Gemini routes.
- Retained offline checks cover provider discovery, assistant/tool history, Windows
  environment, API-key exclusion, UTF-8, low effort, limits, usage accounting, and
  invalid JSON, model mismatch, and provider errors. All 13 profile configurations
  are checked against backups for preserved role and tool controls.
- These are smoke and regression checks, not an exhaustive software benchmark.
  No system guarantees 100% accuracy or can perform every task. Low Opus 4.8 effort
  trades reasoning depth for latency/usage; Anthropic recommends high/xhigh for
  complex coding. The user's low-effort request is preserved without silent escalation.
- The CLI bridge has harness overhead and sends the bounded current transcript
  on each inference. No percentage of token savings is claimed. Use /usage and
  representative tasks to compare actual usage; Pro limits remain shared.
- The requested in-app browser execution tool was unavailable, so no visual UI
  verification is claimed. Existing Hermes source modifications were preserved;
  the dirty checkout was not upgraded or committed. Paid usage-credit settings
  were not changed. No service startup persistence was added.

Start a new Hermes conversation to adopt the new model and prompt configuration:

```powershell
hermes -p backend chat
hermes -p architecture chat
```

Backups and runnable setup checks:
~/.claude/backups/ponytail-20261002-063629/

## Primary references

- https://code.claude.com/docs/en/costs
- https://code.claude.com/docs/en/headless
- https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-or-max-plan
- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices
- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-4-8
- https://hermes-agent.nousresearch.com/docs/user-guide/configuration
- https://hermes-agent.nousresearch.com/docs/developer-guide/context-compression-and-caching
- https://github.com/hermegeddon/hermes-claude-code/tree/main/plugins/claude-code-provider

The short PDF and November 2025 blog are older references, not a new October 2026
release. Current model guidance was checked on the setup date.
