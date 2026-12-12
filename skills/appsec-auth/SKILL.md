---
name: appsec-auth
description: Application security and auth: OAuth2/OIDC PKCE, JWT vs sessions, cookie security, RBAC/ABAC/IDOR prevention, OWASP defenses (XSS/SQLi/CSRF/SSRF), and secrets hygiene.
---

# Application Security & Auth

Enforce security invariants at server boundaries. Never rely on client-side checks, obscurity, or framework defaults without verifying them.

## 1. Authentication & Sessions
- **OAuth2 / OIDC**: always use Authorization Code flow with **PKCE** (`S256`), validate `state` (CSRF) and `nonce` (OIDC replay), and verify `iss`/`aud`/`exp` against pinned JWKS.
- **Sessions vs JWTs**: prefer opaque server/DB/Redis session IDs for web apps (instant revocation, small cookie). If using JWTs, keep access tokens short-lived (5-15 min), verify `alg` explicitly (reject `none` and key-confusion), and rotate refresh tokens with reuse detection.
- **Cookies**: set `HttpOnly; Secure; SameSite=Lax` (or `Strict` where cross-site nav isn't needed). Never store auth tokens in `localStorage` when XSS risk exists.
- **Passwords**: hash with Argon2id (or bcrypt cost >=12); use constant-time comparison for tokens/HMACs (`crypto.timingSafeEqual`).

## 2. Authorization (Stop IDOR / BOLA)
- Enforce authentication and ownership/tenant checks on **every** handler/resolver/server action; never trust client-supplied `userId`/`role`/`tenantId`.
- Scope DB lookups directly by authenticated principal (`WHERE id = $1 AND tenant_id = $2`). Default-deny missing roles or unknown actions.

## 3. Input Validation & OWASP Defenses
- **Injection (SQLi / Cmd)**: always use parameterized queries/bound placeholders; never interpolate strings into SQL, shell commands (`execFile`/`spawn` with arg arrays, `shell: false`), or `eval`.
- **XSS & CSP**: escape output by context; avoid `dangerouslySetInnerHTML`/`innerHTML` (sanitize strict allowlist with DOMPurify if unavoidable); set `Content-Security-Policy`, `X-Content-Type-Options: nosniff`.
- **CSRF**: enforce `SameSite` cookies + CSRF token (or custom header + strict CORS origin allowlist; never `Access-Control-Allow-Origin: *` with `Allow-Credentials: true`).
- **SSRF**: validate/allowlist schemes (`https` only) and hostnames; resolve DNS and block private/loopback/link-local/metadata IPs (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, `::1`, `fc00::/7`) before connecting, and disable unsafe redirects.
- **Path Traversal & Uploads**: canonicalize paths (`path.resolve`) and verify `resolved.startsWith(root + path.sep)`; verify MIME/magic bytes, enforce max size, store uploads outside executable roots.

## Verification
- Write negative security tests: unauthenticated (`401`), cross-user/cross-tenant IDOR (`403`/`404`), malformed/oversized input (`400`/`422`), SSRF private IP rejection, and expired/tampered token rejection. Run dependency audit (`pnpm audit` / `pip-audit` / `govulncheck` / `cargo audit`).
