---
name: api-design
description: Design and review REST, GraphQL, gRPC, and OpenAPI contracts: resource modeling, pagination, idempotency, RFC 9457 errors, rate limits, versioning, and webhooks.
---

# API Design

Design explicit, backwards-compatible boundaries around existing codebase conventions before writing handlers.

## 1. Contract & Protocol Selection
- **REST**: default for resource CRUD, HTTP caching, and external clients. Use plural nouns (`/orders/{id}`), standard verbs, and status codes (`200`, `201` + `Location`, `204`, `400`, `401`, `403`, `404`, `409`, `422`, `429`).
- **GraphQL**: use only when multiple clients query arbitrary nested projections; enforce persisted queries, depth/complexity caps, and DataLoader batching to block N+1 amplification.
- **gRPC / Protobuf**: internal low-latency service boundaries or streaming; keep fields optional/additive, never reuse field numbers.
- Define schema first (OpenAPI 3.1 / Zod / `.proto`) as the single source of truth for types, validation, and docs.

## 2. Pagination, Filtering & Sorting
- Default to **opaque cursor pagination** (`cursor`, `limit` with hard server max e.g. 100) for mutable feeds/lists. Require a deterministic tie-breaker sort (`ORDER BY created_at DESC, id DESC`).
- Use offset/page numbers only for small static tables or admin UIs needing page jumps.
- Return `{ data, page: { nextCursor, hasMore } }` so envelope expansion never breaks clients.

## 3. Idempotency, Concurrency & Errors
- Require `Idempotency-Key` on non-idempotent mutations with side effects (payments, orders, provisioning). Store `(key, request_hash, response_status, response_body)` with TTL; reject mismatched payloads on the same key with `409`/`422`.
- Use `ETag` / `If-Match` or a monotonic `version` column for optimistic concurrency on updates (`409` or `412` on conflict).
- Use **RFC 9457 Problem Details** (`type`, `title`, `status`, `detail`, `instance`, optional `errors[]` field map). Never leak stack traces, SQL errors, or internal paths.

## 4. Versioning, Rate Limiting & Webhooks
- Evolve additively first (optional fields, new endpoints). Break only behind explicit versioning (`/v1/`, `/v2/`) with `Sunset`/`Deprecation` headers.
- Return `Retry-After` and `RateLimit-*` headers on `429`. Differentiate auth, read, and expensive write quotas.
- Webhooks: sign raw request body with HMAC-SHA256 + timestamp header, reject stale timestamps (e.g. >5 min) against replay, verify with constant-time compare, deliver at-least-once with exponential backoff, and design consumers to be idempotent on `event.id`.

## Pitfalls & Verification
- Avoid `200 OK` error wrappers, unbounded list queries without `limit`, secrets/PII in query strings, or breaking field changes.
- Verify request/response shapes against OpenAPI/schema tests, cursor boundaries, duplicate `Idempotency-Key` replay/mismatch, `400`/`422`, and `429`/webhook HMAC checks.
