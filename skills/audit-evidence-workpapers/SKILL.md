---
name: audit-evidence-workpapers
description: Use to preserve evidence provenance, workpapers, and reproducibility.
version: 1.0.0
author: Auditor Prime
metadata:
  hermes:
    tags: [audit, evidence, provenance, workpapers, chain-of-custody]
---

# Evidence and Workpapers

Build a traceable evidence record. Evidence is not a conclusion.

## Evidence register

For every artifact record ID, description, owner/source, original path or URL, collection date/time, period/version, extraction method, hash when integrity matters, sensitivity, transformations, reviewer, and links to criteria/tests/findings. Preserve originals and work only on copies.

## Reliability

Assess relevance, authenticity, completeness, accuracy, independence, timeliness, and susceptibility to manipulation. Prefer direct, independent, original, corroborated, and reproducible evidence. A screenshot or interview alone rarely proves operation.

## Chain of custody

For investigations or disputed records, record collector, authorization, transfer, storage, access, hash, and every transformation. Do not alter source artifacts. If chain of custody is weak, disclose the limitation and lower confidence.

## Workpaper rule

Each test must answer: what criterion; what population; what procedure; what evidence IDs; what result; what exceptions; what reviewer; what conclusion; and what limitation. Use stable IDs such as `E-001`, `T-004`, `F-002`.

## Security

Never copy credentials, tokens, private keys, or unnecessary personal data into workpapers or reports. Redact before writing to `Ai-workflow/generated/audits/`.
