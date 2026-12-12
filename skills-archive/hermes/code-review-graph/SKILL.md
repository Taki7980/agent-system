---
name: code-review-graph
description: Use when building, querying, or reviewing code with CRG.
---

# Code Review Graph (CRG) Skill

Use this skill to initialize, query, visualize, and synchronize persistent AST knowledge graphs with Tree-sitter for zero-token-waste code navigation, dependency analysis, blast-radius calculation, and diff reviews.

## 🎯 When to Use
- Starting a new project or onboarding an agent into an existing repository.
- Investigating function/class callers, callees, and dependencies without burning tokens on full-corpus greps.
- Analyzing the blast radius and regression risks of proposed edits before making changes.
- Performing structured, AST-grounded code reviews on Git working trees or PR branches.
- Syncing code changes into `ai-workspace` or native agent memory layers.

---

## 🚀 1. Setup & Initialization

Verify installation and ensure the repository root contains `.code-review-graph` marker:

```bash
# 1. Verify / Install CRG CLI
code-review-graph --version || pip install code-review-graph

# 2. Ensure project root has marker directory
mkdir -p .code-review-graph

# 3. Build full initial graph (Tree-sitter AST parse)
code-review-graph build --repo "<REPO_ROOT>"

# Optional: if storing artifacts inside ai-workspace
code-review-graph build --repo "<REPO_ROOT>" --data-dir "<REPO_ROOT>/ai-workspace/graph-data"
```

---

## 🔍 2. Zero-Token Navigation & Relationship Queries

Never run recursive file reads or wide regex greps for architectural exploration. Query the graph directly:

### Relationship Queries (`query`)
```bash
# Callers of a function/method
code-review-graph query callers_of "<SYMBOL_NAME>" --repo "<REPO_ROOT>"

# Callees (functions called by symbol)
code-review-graph query callees_of "<SYMBOL_NAME>" --repo "<REPO_ROOT>"

# Find unit tests covering a function/struct
code-review-graph query tests_for "<SYMBOL_NAME>" --repo "<REPO_ROOT>"

# Inheritance & implementation hierarchy
code-review-graph query inheritors_of "<CLASS_NAME>" --repo "<REPO_ROOT>"

# Module import dependencies
code-review-graph query imports_of "<FILE_OR_MODULE>" --repo "<REPO_ROOT>"
code-review-graph query importers_of "<FILE_OR_MODULE>" --repo "<REPO_ROOT>"
```

### Full-Text / Entity Search
```bash
# Search functions, classes, or types by pattern
code-review-graph search "<QUERY>" --repo "<REPO_ROOT>"
```

---

## 💥 3. Blast Radius & Change Impact (`impact`)

Before modifying code or when reviewing diffs, compute exact affected nodes up to 2 hops away:

```bash
# Auto-detect uncommitted git changes and assess impact
code-review-graph impact --repo "<REPO_ROOT>"

# Explicitly test blast radius for specific modified files
code-review-graph impact --files <path/to/file1> <path/to/file2> --repo "<REPO_ROOT>"
```

---

## 🔄 4. Incremental Updates & Maintenance

Keep the graph synchronized with your worktree:

```bash
# Quick incremental update (parses only changed files)
code-review-graph update --repo "<REPO_ROOT>"

# Refresh architecture wiki & interactive visualization
code-review-graph wiki --repo "<REPO_ROOT>"
code-review-graph visualize --repo "<REPO_ROOT>"
```

---

## 🤝 5. Synergy with AI-Workspace & Superpowers

When running in an `ai-workspace` repository:
1. Store graph database in `.code-review-graph` or `ai-workspace/graph-data/`.
2. Connect `traverse.ps1` or custom agent router to invoke `code-review-graph query` and `impact`.
3. Feed blast radius output from `code-review-graph impact` directly into `superpowers:requesting-code-review` and `.ai/HANDOFF.md` invariants to focus review strictly on impacted nodes.
