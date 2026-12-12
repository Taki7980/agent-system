---
name: context7
description: "Fetch live, version-specific framework documentation and code examples via Context7 MCP to eliminate outdated API hallucinations."
version: 1.0.0
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [mcp, context7, docs, documentation, api-reference, upstash]
    category: mcp
---

# Context7 MCP

`context7` provides live, up-to-date documentation and official code examples directly to AI coding agents. It prevents hallucinations by retrieving exact API signatures for modern frameworks and libraries (Next.js, Tailwind v4, Pydantic v2, Fastify, Prisma, etc.).

## When to use

- Building or debugging features using modern libraries where APIs frequently break or change between versions.
- Verifying migration patterns (e.g. Next.js App Router vs Pages Router, Pydantic v1 vs v2).
- Checking official configurations or SDK usage before writing code.

## MCP tools

1. `resolve-library-id`:
   - Matches a query (e.g., "nextjs", "tailwind", "fastapi") to the official Context7 library ID.
2. `query-docs`:
   - Takes a `libraryId` and natural language query to retrieve targeted documentation sections and real-world examples.

