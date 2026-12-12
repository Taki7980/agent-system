---
name: database-engineering
description: Schema modeling, indexing, EXPLAIN ANALYZE query tuning, N+1 removal, transactions, connection pooling, safe online migrations, and Postgres RLS policies.
---

# Database Engineering

Optimize schema, queries, and locking for the workload's real access patterns before tuning application code.

## 1. Schema Modeling
- Model around core queries and invariants. Use `timestamptz` (UTC), `numeric` for money (never float), `bigint` or UUIDv7 for ordered keys, and explicit `NOT NULL` + `CHECK` + `FOREIGN KEY` constraints where integrity matters.
- Normalize first; denormalize only measured read hotspots with an explicit sync owner (trigger, transaction, or outbox).
- Prefer explicit lookup/enum constraints or narrow status columns over unbounded JSON blobs for queried/indexed attributes.

## 2. Indexing & Query Plans
- Never guess performance: run `EXPLAIN (ANALYZE, BUFFERS)` (or `EXPLAIN ANALYZE` in MySQL/SQLite `EXPLAIN QUERY PLAN`) on realistic data volume.
- Watch for: `Seq Scan` on large tables, `Rows Removed by Filter` dwarfing returned rows, external disk sorts (`Sort Method: external merge`), and nested-loop explosions.
- **Composite indexes**: put equality (`=`) columns first, range/sort (`>`, `<`, `ORDER BY`) columns last (e.g., `(tenant_id, status, created_at DESC)`).
- Use **partial indexes** (`WHERE deleted_at IS NULL`) for hot subsets and **covering indexes** (`INCLUDE (...)`) to enable Index-Only Scans.
- Index foreign keys used in joins or parent deletes. Avoid over-indexing write-heavy tables.
- Eliminate N+1 queries with joins, `WHERE id = ANY($1)` batching, or DataLoaders. Always paginate or bound queries (`LIMIT`).

## 3. Transactions, Concurrency & Pooling
- Keep transactions short; never hold an open DB transaction across external HTTP calls, file I/O, or LLM requests.
- Use `READ COMMITTED` by default; step up to `SERIALIZABLE` or `SELECT ... FOR UPDATE` (or `SKIP LOCKED` for job queues) for inventory/balance/state-machine races. Lock tables/rows in deterministic order to prevent deadlocks.
- Pool connections (`pgBouncer` / pool max sized to DB cores + I/O, never unbounded per serverless invocation) and enforce `statement_timeout` + `lock_timeout`.

## 4. Safe Migrations & Multi-Tenant Security
- Make DDL backwards-compatible across rolling deploys (expand-contract): add nullable column -> backfill in bounded batches -> switch reads/writes -> drop old column later.
- In Postgres, use `CREATE INDEX CONCURRENTLY` (outside transactions) and `NOT VALID` + `VALIDATE CONSTRAINT` to avoid `ACCESS EXCLUSIVE` table locks.
- Enable Row-Level Security (`RLS`) for tenant isolation; index every policy column (`tenant_id`, `user_id`) and test cross-tenant rejection.

## Verification
- Run `EXPLAIN (ANALYZE, BUFFERS)` before/after index or query edits; test forward migration safety, races, and tenant isolation.
