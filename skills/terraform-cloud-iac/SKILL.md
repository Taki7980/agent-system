---
name: terraform-cloud-iac
description: Author and review Terraform or OpenTofu cloud infrastructure with remote locked state, modular boundaries, safe state refactors (moved/import), least-privilege IAM, drift checks, and plan/apply CI gates. Use for .tf modules, state changes, or cloud IaC.
---

# Terraform & Cloud IaC

Keep infrastructure declarative, reproducible, and reviewable through locked remote state, explicit module contracts, and non-destructive state transitions.

## 1. State, Backends & Workspaces
- Always store state in an encrypted, versioned, locking remote backend (e.g., S3 + native lockfile/DynamoDB, GCS with versioning, HCP Terraform) — never commit `*.tfstate` or `.terraform/` to git.
- Separate state blast radius by environment and lifecycle tier (e.g., `network/`, `data/`, `app/`) so a bad app change cannot threaten stateful databases.
- Pin `required_version`, provider `source`, and pessimistic version constraints (`~> 5.0`) alongside a committed `.terraform.lock.hcl`.

## 2. Module Boundaries & Safe Inputs
- Keep modules focused on a single cohesive capability with typed `variable` blocks, `validation {}` rules, `nullable = false` where appropriate, and explicit `sensitive = true` on secrets.
- Mark secret outputs `sensitive = true` and prefer runtime secret injection (Secrets Manager / KMS / OIDC workload identity) over passing static credentials through Terraform variables.
- Safe refactor without destroy/recreate using declarative `moved` blocks:

```hcl
moved {
  from = aws_s3_bucket.logs
  to   = module.audit_logs.aws_s3_bucket.this
}
```

## 3. Zero-Downtime & IAM Hygiene
- Use `lifecycle { create_before_destroy = true }` on resources that back live traffic (load balancer target groups, certificates, launch templates) and `prevent_destroy = true` on stateful stores (RDS, S3 buckets, KMS keys).
- Scope IAM policies to exact actions and resource ARNs (avoid `Action = "*"`, `Resource = "*"`); prefer short-lived OIDC federation in CI over long-lived IAM keys.
- Prefer `for_each` over `count` for collections of named resources so removing an item from the middle does not shift indices and destroy/recreate neighbors.

## Pitfalls
- **`count` index shifting**: removing element `0` from a `count`-indexed list destroys and recreates elements `1..N`.
- **Manual `terraform state rm/mv` without review**: use `moved {}` and `import {}` blocks checked into PRs so state transitions are peer-reviewed and repeatable across environments.
- **Unreviewed `-auto-approve` in CI**: running `apply -auto-approve` on PRs or without saving/reviewing a plan file risks accidental deletions (`-/+` replace on stateful DBs).
- **Secrets in state**: `random_password` or `tls_private_key` values are stored in plaintext inside `.tfstate` even when marked `sensitive`; restrict state bucket IAM strictly.

## Verification
- Format and validate before commit: `terraform fmt -check -recursive` and `terraform validate`.
- Run static/policy checks (`tflint`, `trivy config .` or `checkov`) for misconfigurations and overly broad IAM/security groups.
- Generate and inspect the plan (`terraform plan -out=tfplan`) and verify unexpected `destroy` or `replace` (`-/+`) actions are absent before applying.
