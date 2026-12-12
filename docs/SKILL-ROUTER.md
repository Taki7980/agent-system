# Skill Router (`router/skill-router.js`)

The skill router eliminates upfront prompt bloat from loading 180+ skills while still activating the exact right skill(s) when a task needs them.

## How It Works

`router/skill-router.js` reads only the first 4 KB (`YAML` frontmatter `name` and `description`) of each `SKILL.md` in `~/.agents/skills`, taking ~30 ms with zero LLM calls, and selects at most `MAX = 3` skills across three priority tiers:

1. **Explicit mention:**
   - Hyphenated skill names mentioned verbatim (e.g. `safe-refactor`, `caveman-compress`).
   - Single-word skill names written as `<name> skill` or `skill <name>`.
2. **Ordered regex rules (`RULES`):**
   - Hand-tuned regex patterns matching everyday phrasing that formal skill descriptions miss (e.g. "flaky login" -> `diagnosing-bugs`, "my CLAUDE.md is too long" -> `caveman-compress`, "stress-test my plan" -> `grilling`).
3. **BM25 lexical scoring + `AUTO_INTENT` gates:**
   - Stems tokens, strips ~100 generic stopwords (`use`, `build`, `fix`, `file`, `api`, etc.), and weights skill-name tokens 3x (2x extra boost for rare distinctive name terms shared by `<= 2` skills).
   - Requires `score >= 7` and either `>= 2` distinct term hits or a distinctive name hit.
   - Broad-risk skills in `AUTO_INTENT` (e.g. `analyze-data-quality`, `full-output-enforcement`, `repomix`) must also pass a strict intent regex to prevent false triggers.

### Zero-Token Guarantees

- **Trivial / everyday prompts stay silent:** Prompts like `"fix typo in README"`, `"explain this error message"`, or slash commands (`/...`) output **nothing** (0 tokens injected).
- **Per-session deduplication:** When `session_id` is passed via hook stdin JSON, previously hinted skills are recorded in `os.tmpdir()/claude-skill-router/<session_id>.json` so each skill is hinted at most once per session.
- **Codex-only / hook-managed filter (`SKIP`):** Never wastes Claude hint slots on skills managed directly by Codex (`imagegen`, `figma-*`, `documents`, `pdf`, etc.) or session-level mode flags (`caveman`, `ponytail`, `i-have-adhd`).

## Usage Across Tools

- **Claude Code:** Configured automatically via `UserPromptSubmit` hook in `~/.claude/settings.json`.
- **Codex:** Configured automatically via `UserPromptSubmit` hook in `~/.codex/hooks.json`.
- **T3 Code, OpenCode, Antigravity, or scripts:** Instructed in `rules/AGENTS.md` to run on non-trivial tasks:
  ```bash
  node ~/.claude/hooks/skill-router.js --query "your task description"
  ```
  It prints tab-separated `<skill>\t<score|rule>\t<path-to-SKILL.md>` so the agent reads only the matched `SKILL.md` file(s).

## Testing & Extending

Run the built-in regression test suite (~30 assertions covering rules, BM25 hits, false-positive exclusions, and trivial prompts):

```bash
node ~/.claude/hooks/skill-router.js --test
```

When adding a new skill to `~/.agents/skills/<name>/SKILL.md`:
1. Keep its YAML `description` focused on distinctive keywords.
2. Add a rule in `RULES` only if everyday prompts phrase the task without those keywords.
3. Re-run `link-agents.ps1` (Windows) or `link-agents.sh` (macOS/Linux) and `node ~/.claude/hooks/skill-router.js --test`.
