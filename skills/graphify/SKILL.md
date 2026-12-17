---
name: graphify
description: Use when querying large codebases. Builds a knowledge graph.
---

# Graphify

**A code knowledge graph skill.** Type `/graphify` or use this skill to read a project folder, build a knowledge graph, and query architecture without loading full files.

Fully multimodal. Drop in code, PDFs, markdown, screenshots, diagrams — graphify uses Claude/Gemini vision to extract concepts and relationships and connects them into one graph.

## Commands

- **Build/Rebuild Graph**: Run `rtk graphify . rtk` on the project root.
- **Search Architecture**: Run `rtk graphify query "<question>" rtk`.
- **Relationship between two nodes**: Run `rtk graphify path "<A>" "<B>" rtk`.
- **Explain a concept**: Run `rtk graphify explain "<concept>" rtk`.
- **Identify God Nodes**: Run `rtk graphify god-nodes rtk`.
- **Incremental update**: Run `rtk graphify update . rtk` after code changes (no LLM cost).

## Operating Rules

1. Before grepping a massive codebase, check if `graphify-out/graph.json` exists. If so, run `graphify query` instead of raw file searches.
2. If the user asks for `/graphify`, run `graphify .` to generate the interactive graph, reports, and knowledge base.
3. Read `graphify-out/GRAPH_REPORT.md` for a high-level overview of the system architecture.
4. If `graphify-out/wiki/index.md` exists, use it for broad project navigation instead of raw source browsing.
5. You can output Mermaid flowcharts via `graphify export callflow-html`.
