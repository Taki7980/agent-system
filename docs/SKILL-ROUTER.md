# Skill Router v3 (`~/.agents/scripts/skill-router.js`)

The v3 skill router eliminates upfront static prompt bloat from loading 200+ skills across **Claude Code, Codex, OpenCode, and Antigravity**, while still activating the exact right skill(s) on demand.

- **Canonical router:** `router/skill-router.js` -> installed to `~/.agents/scripts/skill-router.js`
- **Compatibility shim:** `hooks/claude/skill-router.js` -> installed to `~/.claude/hooks/skill-router.js` (delegates directly to `~/.agents/scripts/skill-router.js` so Codex `hooks.json` and legacy paths keep working)

## How It Works

`skill-router.js` caches parsed frontmatter (`name`, `description`) and `SKILL.md` body sizes in `os.tmpdir()/agent-skill-router/index-v3.json` (keyed by skill count, max mtime, and directory list hash), and selects at most **`MAX = 2`** non-conflicting skills per prompt:

1. **Prompt sanitization & fast exits:**
   - Strips fenced code blocks, long inline code, stack-trace lines, URLs, and negated action phrases (`"don't refactor"`, `"skip docker"`, etc.) before matching.
   - Ignores slash commands (`/...`), pure definitional questions (`isPureQuestion`, e.g. `"what is kubernetes"`), and everyday coding prompts with **0 tokens** injected.
2. **Explicit mention + weighted symptom rules (`RULES`):**
   - Hyphenated skill names mentioned verbatim or `<name> skill` / `skill <name>`.
   - Weighted regex rules tailored to real engineering symptoms (Postgres slow queries, CORS/502/TLS, circuit breakers, goroutine leaks, WCAG accessibility, OWASP/Strix, etc.).
3. **Hardened BM25 + `AUTO_INTENT` gates + Workspace repo boosts:**
   - Stems tokens, strips generic stopwords, weights skill names 3x, penalizes oversized bodies (`> 25 KB`), and requires strict intent patterns (`AUTO_INTENT`) for fuzzy BM25 hits.
   - Inspects the active working directory (`--cwd`) for project markers (`go.mod`, `Cargo.toml`, `pyproject.toml`, `package.json`, `Dockerfile`, `.github/workflows`, etc.) to break ties toward the repo's real stack.
4. **Conflict-group deduplication & slot-2 gating (`CONFLICT_GROUPS`):**
   - Ensures overlapping skills (e.g. multiple UI taste skills, multiple review skills, multiple security pentest skills) never take both slots.
   - Gates slot #2 on confidence and size so weak secondary rules do not piggyback onto strong primary matches.

### Per-Session Deduplication

Routed skills are deduplicated per `(host, sessionId)` under `os.tmpdir()/agent-skill-router/sessions/` with automatic 24-hour TTL pruning, so each skill is hinted at most once per conversation.

## Native Integration Across All 4 Harnesses

- **Claude Code (`UserPromptSubmit`):** `node "~/.agents/scripts/skill-router.js" --claude`
- **Codex (`UserPromptSubmit`):** `~/.claude/hooks/skill-router.js` shim
- **Antigravity (`PreInvocation` via `dev-efficiency` plugin):** `node ~/.agents/scripts/skill-router.js --antigravity` (emits `injectSteps` on `invocationNum === 0`)
- **OpenCode (`hooks/opencode/skill-router.ts`):** `chat.message` runs `--json --host opencode --session <id> --cwd <dir> --query <prompt>`
- **Manual / CLI query:** `node ~/.agents/scripts/skill-router.js --query "your task description"` (add `--explain` to inspect candidate scores, rule weights, BM25 scores, and repo boosts)

## Testing & Auditing

```bash
node ~/.agents/scripts/skill-router.js --test    # Regression suite across rules, BM25, repo boosts, conflict groups, and Antigravity format
node ~/.agents/scripts/skill-router.js --audit   # Validates frontmatter integrity across all 202+ active skills
```

When adding a new skill to `~/.agents/skills/<name>/SKILL.md`:
1. Keep YAML frontmatter concise (`<= 500` chars) with distinctive domain keywords.
2. Add an `AUTO_INTENT` gate and/or weighted `RULES` / `CONFLICT_GROUPS` entry if appropriate.
3. Re-run `pwsh -File ~/.agents/link-agents.ps1` (Windows) or `bash ~/.agents/link-agents.sh` (macOS/Linux), which also syncs Claude `skillOverrides`, Codex `# BEGIN MANAGED SKILLS`, and runs `--audit`.
