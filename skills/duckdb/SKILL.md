---
name: duckdb
description: "Ultra-fast in-process SQL engine to query CSV, Parquet, JSON logs, and SQLite directly from CLI without token bloat."
version: 1.0.0
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [sql, duckdb, logs, json, parquet, csv, analysis, token-saver]
    category: software-development
---

# DuckDB CLI

`duckdb` is an in-process SQL OLAP engine. For AI coding agents, it eliminates the need to pump massive log files, JSON traces, or CSV tables into LLM context. Agents can aggregate, filter, and inspect datasets in milliseconds using standard SQL queries.

## When to use

- Inspecting JSON logs, API traces, or error dumps without reading huge files.
- Querying CSV or Parquet files directly.
- Comparing database tables or analyzing performance metrics.
- Running fast analytical queries with zero server configuration.

## Quick CLI usage

```bash
# Query JSON lines file directly
duckdb -c "SELECT level, count(*) FROM read_ndjson('logs.json') GROUP BY level ORDER BY count(*) DESC;"

# Query CSV file with automatic header/type inference
duckdb -c "SELECT * FROM 'data.csv' WHERE status = 'error' LIMIT 10;"

# Export queried slice to markdown or json
duckdb -markdown -c "SELECT * FROM 'metrics.parquet' ORDER BY duration DESC LIMIT 5;"

# Read SQLite database directly
duckdb -c "ATTACH 'app.db' AS db (TYPE sqlite); SELECT * FROM db.users LIMIT 5;"
```

## Tips for Agents

- Use `-json` or `-markdown` flags for structured output.
- Always append `LIMIT` to avoid dumping oversized results to terminal.
- Use DuckDB built-in agent mode (`duckdb -c "..."`) which automatically formats bounded output.
