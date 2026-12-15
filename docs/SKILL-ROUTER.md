# Skill Router v5 (`~/.agents/scripts/skill-router.js`)

The v5 skill router eliminates upfront static prompt bloat from loading 269 active skills (plus 334 top-level archived Hermes skills) across **Claude Code, Codex, OpenCode, Antigravity, and T3 Code**, while still activating the exact right skill(s) on demand across every host and subagent.

- **Canonical router:** `router/skill-router.js` -> installed to `~/.agents/scripts/skill-router.js`
- **Compatibility shim:** `hooks/claude/skill-router.js` -> installed to `~/.claude/hooks/skill-router.js` (delegates directly to `~/.agents/scripts/skill-router.js` so Codex `hooks.json` and legacy paths keep working)

## How It Works

`skill-router.js` indexes `~/.agents/skills` (269 active skills), extra provider roots (`~/.claude/skills/synced`, `~/.claude/plugins/cache`, `~/.codex/skills`, `~/.codex/plugins/cache`, `~/.gemini/config/plugins`, `~/.gemini/antigravity-cli/builtin/skills`), archived Hermes skills (`~/.agents/skills-archive/hermes/`, 334 top-level skills installed by default unless `--skip-archive` was passed), and workspace skill overrides (`<cwd>/.agents|.agent|.gemini|.claude|.codex/skills`). It caches parsed frontmatter, term frequencies, and precomputed BM25 IDF/doc-length stats in `os.tmpdir()/agent-skill-router/index-v5.json` (with fast root-dir mtime + 5-minute TTL validation so warm CLI invocations avoid recursive directory walks) and workspace caches under `ws-cache/`. Every skill is assignable on every host (no host-based skip lists), and the router selects at most **`MAX = 2`** automatic non-conflicting skills per prompt (explicit mentions bypass `MAX = 2`):

1. **Prompt sanitization & fast exits:**
   - Strips fenced code blocks, long inline code, stack-trace lines, URLs, and negated action phrases (`"don't refactor"`, `"skip docker"`, etc.) before matching.
   - Ignores unknown slash commands and resolves known `/skill-name` commands. Skips pure definitional questions (`isPureQuestion`, e.g. `"what is kubernetes"`) and trivial prompts with **0 tokens** injected.
2. **Explicit mention + weighted symptom rules (`WEIGHTED_RULES`):**
   - Matches hyphenated/underscored skill names verbatim, prefixed mentions (`/name`, `$name`, `@name`), `<name> skill` / `skill <name>`, and verb-qualified distinctive skill names (`use/apply/run/with/via/enable/invoke/assign/using <name>`).
   - Guards generic single-word skill names (`index`, `docs`, `fix`, `research`, `report`, `theme`, `plugin`, `coverage`, `qa`, etc.) so normal prose like `"use the index"` or `"run research"` does not force-load a skill unless prefixed (`/index`, `$research`) or qualified with `skill`.
   - Weighted regex rules tailored to real engineering symptoms (Postgres slow queries, CORS/502/TLS, circuit breakers, goroutine leaks, WCAG accessibility, OWASP/Strix, etc.).
3. **Precomputed BM25 + `AUTO_INTENT` gates + Workspace repo boosts:**
   - Automatic BM25 runs only over `~/.agents/skills` and workspace skills (`autoBm25`); external provider/plugin skills are explicit-mention only so plugin catalogs never hijack unrelated prompts. Archived Hermes skills under `~/.agents/skills-archive/hermes/` (when installed without `--skip-archive`) stay out of baseline prompts and are activated on demand via explicit mention (such as `use ast-grep` or `/gsd-debug`) or targeted matching.
   - Stems tokens, strips generic stopwords, weights skill names 3x, penalizes oversized bodies (`> 25 KB`), and requires strict intent patterns (`AUTO_INTENT`) for fuzzy BM25 hits.
   - Deduplicates near-identical names (case/underscore/hyphen normalized) across roots (`~/.agents/skills` beats extra provider roots; workspace skills override globals).
   - Inspects the active working directory (`--cwd`) for project markers (`go.mod`, `Cargo.toml`, `pyproject.toml`, `package.json`, `Dockerfile`, etc.) to break ties toward the repo's real stack.
4. **Conflict-group deduplication & slot-2 gating (`CONFLICT_GROUPS`):**
   - Ensures overlapping skills (e.g. multiple UI taste skills, multiple review skills, multiple security pentest skills) never take both slots.
   - Gates slot #2 on confidence and size so weak secondary rules do not piggyback onto strong primary matches.

### Per-Session & Per-Agent Deduplication

Routed skills are deduplicated per `(host[:agent], sessionId)` under `os.tmpdir()/agent-skill-router/sessions/` with automatic 24-hour TTL pruning. Pass `--agent <role>` (or `agent`/`subagent_type`/`role` in stdin JSON) so subagents in the same session get independent skill hints.

## Native Integration Across All 4 Harnesses

- **Claude Code (`UserPromptSubmit`):** `node "~/.agents/scripts/skill-router.js" --claude`
- **Codex (`UserPromptSubmit`):** `~/.agents/scripts/skill-router.js --codex`
- **Antigravity (`PreInvocation` via `dev-efficiency` plugin):** `node ~/.agents/scripts/skill-router.js --antigravity` (emits `injectSteps` on `invocationNum === 0`)
- **OpenCode (`hooks/opencode/skill-router.ts`):** `chat.message` runs `--json --host opencode --session <id> --cwd <dir> --query <prompt>`
- **Manual / CLI query:** `node ~/.agents/scripts/skill-router.js --query "your task description"` (add `--explain` to inspect candidate scores, rule weights, BM25 scores, and repo boosts; `--bench` to benchmark warm routing latency)

## Testing & Auditing

```bash
node --test tests/*.test.mjs                      # Repository test suite
node ~/.agents/scripts/skill-router.js --test    # Regression suite across rules, BM25, false-positive guards, workspace overrides, conflict groups, and Antigravity format
node ~/.agents/scripts/skill-router.js --audit   # Validates frontmatter integrity across all 269 active skills and reports total indexed across providers
node ~/.agents/scripts/skill-router.js --bench   # Measures 100 warm routes (avg & p95 latency)
```

When adding a new skill to `~/.agents/skills/<name>/SKILL.md`:
1. Keep YAML frontmatter concise (`<= 500` chars) with distinctive domain keywords.
2. Add an `AUTO_INTENT` gate and/or weighted `WEIGHTED_RULES` / `CONFLICT_GROUPS` entry if appropriate.
3. Re-run `pwsh -File ~/.agents/link-agents.ps1` (Windows) or `bash ~/.agents/link-agents.sh` (macOS/Linux), which syncs Claude junctions + `skillOverrides`, keeps Codex skills enabled (removes any legacy `# BEGIN MANAGED SKILLS` disabled block), links Antigravity + T3 Code profiles, and runs `--audit`.
