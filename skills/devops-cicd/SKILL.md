---
name: devops-cicd
description: Multi-stage Dockerfiles, Compose, Kubernetes probes/rollouts, GitHub Actions CI/CD, Terraform IaC safety, zero-downtime deploys, and secrets hygiene.
---

# DevOps & CI/CD

Build reproducible, minimal, least-privilege containers, pipelines, and infrastructure changes with verified rollback paths.

## 1. Docker & Containers
- Always create `.dockerignore` (`.git`, `node_modules`, `.venv`, `target`, `.env*`, test artifacts).
- Use **multi-stage builds**: compile/bundle in builder stage (`node:22-alpine`, `golang:1.23`, `python:3.12-slim`, `rust:1-slim`), copy only runtime artifacts into a minimal runtime (`distroless` or `-slim`/`alpine`).
- Order `Dockerfile` layers from least-to-most volatile (`COPY package.json lockfile` -> `RUN install` -> `COPY .`) for build cache hits.
- Pin base image tags/digests; run as **non-root `USER`**; clean package caches (`rm -rf /var/lib/apt/lists/*`) in the same `RUN` layer; never bake `.env`, SSH keys, or build tokens into image layers (`--mount=type=secret` if needed at build).

## 2. CI/CD Pipelines (GitHub Actions)
- Set explicit top-level `permissions: { contents: read }` (least privilege); grant write scopes only per job.
- Pin third-party actions to full commit SHAs or trusted major versions; cache dependencies keyed by lockfile hash (`actions/cache` or built-in `setup-*` cache).
- Fail fast: run lint/typecheck/unit tests before expensive builds/E2E; configure `concurrency:` to cancel stale PR runs.
- Never interpolate untrusted PR titles/branch names/comments directly into `run:` shell commands (pass via `env:` to prevent script injection).

## 3. Kubernetes & Runtime Operations
- Define `requests` and `limits` (CPU/memory) and explicit `readinessProbe` (dependencies ready) vs `livenessProbe` (deadlock detection only; never fail liveness on downstream outages).
- Configure `terminationGracePeriodSeconds` > app drain time, `RollingUpdate` (`maxUnavailable: 0` where zero-downtime required), and `PodDisruptionBudget`.

## 4. Infrastructure as Code & Releases
- Keep remote state locked and encrypted; separate `plan` (PR) from `apply` (protected main/manual approval). Never run blind `-auto-approve` on destructive diffs.
- Store secrets in secret managers/CI secrets, never in repo files, Dockerfiles, or plain Terraform outputs.
- Ensure every deployment supports backwards-compatible rollback (previous image tag + non-destructive schema).

## Verification
- Validate locally before pushing: `docker build` + container smoke check (`docker run` + health endpoint), `docker compose config`, `actionlint` / workflow syntax check, `terraform fmt -check` + `terraform validate` + `terraform plan` inspection.
