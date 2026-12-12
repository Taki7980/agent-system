---
name: technical-docs
description: High-signal READMEs, concise Architecture Decision Records (ADRs), OpenAPI/endpoint docs, operational runbooks, and migration notes verified against real code with zero AI fluff.
---

# Technical Documentation

Write concise, accurate docs engineers actually read and use. Every command, path, flag, and env var in docs must match current repository files.

## 1. Core Principles
- Verify every path, script, env var, port, and API field against actual codebase files before writing it down. Never invent flags or placeholder URLs (`your-api-key-here` only when explicitly marked placeholder).
- Cut AI prose: no hype ("powerful", "seamless", "comprehensive"), no filler intros, no repeating what a filename or signature already says.
- Show exact runnable commands, concrete inputs/outputs, and edge-case caveats.

## 2. Document Blueprints
- **README.md**:
  1. What it is (1-2 sentences) + key architecture/flow (bulleted or tiny diagram).
  2. Prerequisites & Quickstart (copy-pasteable install, env setup, dev, test commands).
  3. Configuration table (exact env var name, required/default, purpose).
  4. Project layout (top folders only) & troubleshooting common errors.
- **ADR (`docs/adr/NNNN-short-title.md`)**:
  - `Status` (Proposed / Accepted / Superseded) -> `Context` (constraints & measurable forces) -> `Decision` -> `Alternatives Rejected` (1 line each why) -> `Consequences` (costs, migration/reversal effort). Keep under 1 page.
- **Operational Runbook**:
  - `Trigger / Alert` -> `Impact` -> `Immediate Mitigation` (exact commands/flags) -> `Diagnosis Steps` -> `Verification & Escalation`. Write for someone woken up at 3 AM.
- **Migration / Release Guide**:
  - Breaking changes first -> exact before/after code or config diff -> step-by-step upgrade commands -> rollback steps.

## Verification
- Re-read every documented file path, script name, and env var against the repo; run documented commands where safe or verify they match `package.json`/Makefile/CLI `--help`.
