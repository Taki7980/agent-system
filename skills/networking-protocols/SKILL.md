---
name: networking-protocols
description: HTTP/1.1-3 semantics and Cache-Control/ETag, TLS certs, CORS preflight, DNS, WebSockets vs SSE, reverse proxies (Nginx/Caddy), streaming, and debugging 502/504/ECONNRESET.
---

# Networking & Protocols

Diagnose and configure HTTP, TLS, CORS, proxies, and real-time transports accurately from packet/header semantics rather than guesswork.

## 1. HTTP Semantics, Caching & Streaming
- Respect method semantics: `GET`/`HEAD` safe & idempotent (cacheable); `PUT`/`DELETE` idempotent; `POST` non-idempotent unless keyed.
- **Caching**: use `Cache-Control: public, max-age=31536000, immutable` only for content-hashed static assets; use `no-cache` + `ETag`/`Last-Modified` for revalidated HTML/API responses; use `no-store` for private/auth responses. Always include `Vary: Origin, Accept-Encoding` (or `Authorization`) when responses vary by header.
- Set `Content-Encoding` (`zstd`/`br`/`gzip`) at proxy/edge or app middleware, and disable proxy buffering (`X-Accel-Buffering: no`) for SSE/AI token streams.

## 2. CORS, TLS & Real-Time Transports
- **CORS**: browser-only enforcement. For credentialed requests (`Cookie` / `Authorization`), `Access-Control-Allow-Origin` MUST be an exact allowlisted origin (never `*`), paired with `Access-Control-Allow-Credentials: true` and `Vary: Origin`. Handle `OPTIONS` preflight cleanly (`Access-Control-Allow-Methods`, `Access-Control-Allow-Headers`, `Access-Control-Max-Age`).
- **Transport choice**:
  - **SSE (`text/event-stream`)**: server-to-client streaming (LLM output, progress, feeds). Auto-reconnects with `Last-Event-ID`, works over standard HTTP/2+.
  - **WebSockets**: true bidirectional low-latency messaging (collab, chat, games). Implement heartbeats (`ping`/`pong`), reconnect with jittered backoff, and auth during handshake.
- **TLS**: enforce TLS 1.2+/1.3, serve full intermediate cert chain, validate hostnames/certs (never set `NODE_TLS_REJECT_UNAUTHORIZED=0` in production).

## 3. Reverse Proxies & Failure Diagnosis
- Forward `X-Forwarded-For`, `X-Forwarded-Proto`, `X-Forwarded-Host` ONLY from trusted proxy hops so apps compute real client IPs and HTTPS URLs securely.
- Match timeouts across proxy -> app -> upstream (`proxy_read_timeout` > app timeout; keep-alive idle timeout on upstream server > proxy idle timeout to stop sporadic `502` / `ECONNRESET` races).
- **Quick triage**:
  - `502 Bad Gateway`: upstream crashed, wrong port/bind (`127.0.0.1` vs `0.0.0.0`), or upstream closed keep-alive socket mid-reuse.
  - `504 Gateway Timeout`: proxy timeout shorter than app/DB query or missing SSE flush.
  - `ECONNRESET` / `ETIMEDOUT`: firewall/NAT idle drop, TLS mismatch, DNS failure, or missing socket timeout.

## Verification
- Inspect live headers/handshakes with `curl -i -v` (or `openssl s_client -connect host:443`), check CORS `OPTIONS` preflight headers, and verify proxy keep-alive/streaming behavior under load.
