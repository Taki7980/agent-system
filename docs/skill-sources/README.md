# tstack and pstack import

The manifest pins both upstream commits and records SHA-256 hashes of all 73 imported skill documents (10 tstack, 60 pstack, and 3 Benny skills).

62 skills are new. Five installed skills have the same wording as upstream. Six skills have combined entry points: council, file-pr, leaving-pr-comments, sol-loop, tdd, and teach. Each combined entry selects between verbatim `sources/upstream.md` and `sources/previous.md`; original supporting files are retained. TDD selects general feature development or focused bug fixing; teach selects learning workspaces or code explanations. The other four prefer the current upstream workflow when versions differ. Relative links in source documents resolve from the containing skill directory.

Original instructions have not been rewritten. Combined entry points add selection instructions only. User and repository instructions always govern execution; installing a skill does not authorize its actions. Benny skills require the configured Cursor automation and adapters; installation does not enable automations, Slack messages, or tracker writes. Cursor-only features remain unavailable in harnesses without equivalents.

The router adds explicit workflow triggers, conflict groups, and intent gates for broad principles, styles, automation, and multi-agent workflows. TDD fuzzy routing requires test-first or regression-test intent. The existing two-skill budget and trivial-prompt regression checks remain in place.

Upstream pstack documentation is included under `docs/guide` and `docs/harness`. For links to the original plugin README, use [pstack upstream](https://github.com/cursor/plugins/tree/main/pstack). Licenses are included beside this file.

Verification: source hashes, previous-version hashes, repository/local file equality, `node ~/.agents/scripts/skill-router.js --test`, and `--audit`. The audit permits large-frontmatter warnings because source wording is preserved.
