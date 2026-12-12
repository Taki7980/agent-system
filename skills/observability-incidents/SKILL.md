---
name: observability-incidents
description: Structured JSON logging with correlation IDs, OpenTelemetry tracing, RED/USE metrics, SLOs, low-noise alerts, incident triage, and blameless postmortems.
---

# Observability & Incidents

Make runtime failures immediately diagnosable with low-cardinality telemetry and zero sensitive data leakage.

## 1. Structured Logging
- Emit single-line **JSON logs** in services (`timestamp`, `level`, `msg`, `service`, `requestId`/`traceId`, `durationMs`, `status`, `error`). Keep human-readable pretty printing for local dev only.
- Propagate a `requestId` / W3C `traceparent` across HTTP, queues, and background jobs so one request links across logs and spans.
- **Never log** secrets, auth headers, session tokens, API keys, raw passwords, payment data, or unmasked PII. Redact at logger middleware level.
- Log errors **once** at the handling boundary with structured context (`err`, operation, entity ID), not at every intermediate catch block.

## 2. Metrics, Tracing & Alerts
- **RED metrics** (services): Rate, Errors, Duration (histograms for p95/p99, never averages alone).
- **USE metrics** (resources): Utilization, Saturation (queue depth, pool wait), Errors.
- Keep metric label cardinality strictly bounded: **never** put `userId`, `requestId`, `email`, or unnormalized URLs (`/users/123` -> `/users/:id`) in metric labels.
- OpenTelemetry: create spans around DB queries, external HTTP calls, queue produce/consume, and slow internal stages; record exception + status on error spans.
- Alert on **symptoms / SLO burn** (user-facing error rate, queue lag, latency breach), not transient CPU spikes. Every page-worthy alert needs a runbook action.

## 3. Incident Triage & Postmortems
1. **Mitigate first**: stop user bleed (rollback deploy, disable feature flag, shed load, scale pool/workers) before deep forensics.
2. **Isolate**: check recent deploys/config changes -> error logs/trace failing span -> dependency saturation (DB locks, DNS, third-party timeouts, disk/memory).
3. **Verify recovery**: confirm error rate, latency, and queue depth return to baseline.
4. **Blameless Postmortem**: timeline (UTC), user impact, root cause + contributing factors, detection gap, and concrete owners/actions (code/test/alert/guardrail, not "be more careful").

## Verification
- Inspect emitted log lines on both success and forced error paths: confirm valid JSON, `traceId`/`requestId` continuity, bounded metric labels, and zero leaked secrets.
