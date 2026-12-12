---
name: resilience-patterns
description: Fault tolerance patterns: explicit I/O timeouts, bounded exponential backoff with jitter, circuit breakers, bulkheads, dead-letter queues, and graceful shutdown.
---

# Resilience Patterns

Assume every network call, database query, third-party API, and worker crashes or hangs. Bound every failure so one degraded dependency cannot exhaust threads, sockets, or memory.

## 1. Explicit Timeouts Everywhere
- Never leave default infinite timeouts on HTTP clients, DB pools, gRPC calls, locks, or subprocesses.
- Set separate **connect** and **request/read** timeouts (and total deadline propagation via `AbortSignal.timeout` / `context.WithTimeout`).
- Budget downstream timeouts strictly below caller deadlines so callers do not retry while the server is still doing work.

## 2. Bounded Retries & Jitter
- Retry **only** transient failures (`429`, `502`, `503`, `504`, connection reset/timeout) on **idempotent** operations (or requests carrying an `Idempotency-Key`). Never retry `400`/`401`/`403`/`404`/`422`.
- Always cap attempts (e.g., max 3) + total retry budget, honor `Retry-After` if present, and use **exponential backoff with full jitter** (`random(0, min(cap, base * 2^attempt))`) to prevent thundering herds.

## 3. Circuit Breakers, Bulkheads & Fallbacks
- **Circuit Breaker**: open after consecutive/windowed failure threshold, short-circuit immediately for a cooldown window (save caller threads and give downstream recovery breathing room), probe via half-open before closing.
- **Bulkheads**: isolate connection pools / concurrency semaphores per downstream dependency so slow service A cannot starve calls to healthy service B.
- **Degrade gracefully**: return cached/stale-while-revalidate data, partial non-critical UI, or `503` load-shedding instead of hanging.

## 4. Queues & Graceful Shutdown
- Route repeatedly failing async jobs to a **Dead Letter Queue (DLQ)** with error reason and attempt count; alert on DLQ growth and provide safe replay.
- Handle `SIGTERM`/`SIGINT`:
  1. Mark readiness probe unhealthy immediately so load balancers stop sending new traffic.
  2. Stop accepting new connections/jobs; wait up to drain deadline for in-flight work.
  3. Close DB pools, message consumers, and file handles before exiting.

## Verification
- Test timeout firing (hanging mock server), retry exhaustion + jitter + non-retry on `400`, circuit opening/half-open recovery, and `SIGTERM` draining active requests cleanly.
