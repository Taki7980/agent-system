---
name: repomix
description: "Pack codebases into token-efficient LLM context with Tree-sitter compression, token counting, and Secretlint scanning."
version: 1.0.0
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [codebase, pack, token-saver, context, compression, secretlint, tree-sitter]
    category: productivity
---

# Repomix (formerly Repopack)

`repomix` packs codebases or specific subtrees into single structured files (XML, Markdown, or JSON) optimized for LLMs. It features Tree-sitter AST compression (`--compress`), token budget verification (`--token-budget`), and automated credential scanning via Secretlint.

## When to use

- Ingesting a large codebase or unfamiliar module before planning/refactoring.
- Compressing source code to fit within strict subagent token limits.
- Generating repository-wide context without calling `read_file` dozens of times.
- Scanning code packages for leaked secrets and API keys prior to inspection.

## Quick CLI usage

```bash
# Fast pack current repository to XML
repomix

# Compress files using Tree-sitter to preserve structure (signatures/classes) while saving up to 70% tokens
repomix --compress

# Pack specific directories or glob patterns
repomix --include "src/**/*.ts,lib/**/*.ts"

# Pack to stdout or custom destination
repomix -o output.xml --parsable-style

# Enforce token budget guard for agent tasks
repomix --token-budget 32000
```

## MCP tools (when a repomix MCP server is configured)

- `pack_codebase`: pack directories directly into consolidated format.
- `read_repomix_output`: paginate/read packed output files.
- `grep_repomix_output`: regex search within packed output.
- `pack_remote_repository`: clone and pack remote GitHub repositories.
