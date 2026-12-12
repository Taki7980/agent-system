---
name: system-design
description: Architecture trade-offs, bounded contexts, queues and outbox pattern, Redis/CDN caching, consistency, locking, backpressure, scaling bottlenecks, and ADRs.
---

# System Design

Choose the simplest architecture that satisfies current latency, throughput, consistency, and failure requirements. Defer distributed complexity until single-node boundaries actually saturate.

## 1. Boundaries & Data Flow
- Draw explicit module/service boundaries around cohesive domains and data ownership. Avoid shared-database coupling across independent writers.
- Identify the critical path: separate synchronous user-facing work from asynchronous background work (emails, webhooks, indexing, media processing).
- Prefer a modular monolith until deployment isolation, team scale, or distinct scaling profiles require separate services.

## 2. Asynchronous Messaging & Consistency
- When DB writes must also emit events/jobs, use the **Transactional Outbox** pattern (write row + outbox record in one DB transaction, relay asynchronously) to avoid dual-write drift.
- Design consumers for **at-least-once delivery**: deduplicate via idempotency keys or monotonic versions; route poison messages to a Dead Letter Queue after bounded retries.
- Match consistency to business risk: strong consistency (ACID transaction / single leader) for ledger/auth/uniqueness; eventual consistency for feeds, search indexes, and analytics.

## 3. Caching & Invalidation
- Cache only after measuring DB/upstream cost. Default to HTTP/CDN caching (`Cache-Control`, `ETag`) for public responses, or Redis cache-aside with explicit TTL/eviction (`allkeys-lru`).
- Prevent hot-key stampedes with singleflight/request coalescing or jittered TTLs, and define invalidation explicitly (event delete vs short TTL).

## 4. Scalability, Concurrency & Backpressure
- Eliminate single points of contention: in-process state (move sessions/locks to DB/Redis before horizontal scaling), unbounded queues, unindexed hot rows, and sequential fan-out.
- Apply **backpressure** at ingress: bounded worker pools, max queue depths, load shedding (`503` + `Retry-After`) before OOM or cascading timeouts.
- For cross-process exclusivity, prefer DB constraints/leases over distributed locks; if using Redis leases, require fencing tokens validated by the storage layer.

## 5. Architecture Decision Records (ADRs)
- Record non-trivial architectural choices concisely: Context (constraints & numbers) -> Options Considered -> Decision -> Trade-offs & Reversal Cost.

## Verification
- Trace failure modes: what happens if cache is cold, queue backs up, duplicate event arrives, or primary DB stalls?
- Verify bottlenecks with load/latency numbers (RPS, p95/p99 budget, payload size, fan-out factor) rather than intuition.
