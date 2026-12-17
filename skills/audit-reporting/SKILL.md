---
name: audit-reporting
description: Use to write evidence-linked Markdown audit reports and workpapers.
version: 1.0.0
author: Auditor Prime
metadata:
  hermes:
    tags: [audit, reporting, markdown, findings, workpapers]
---

# Audit Reporting

Write reports that a decision-maker can use and another auditor can reproduce.

## Output location


Write at minimum:

- `report.md` — decision-ready report.
- `engagement-brief.md` — objective, scope, criteria, users, period, limitations.
- `criteria-matrix.md` — exact criteria and sources.
- `evidence-register.md` — provenance and sensitivity-safe evidence IDs.
- `findings-register.md` — stable finding records and status.

Use YAML front matter with engagement ID, audit type, status, criteria versions, scope, report date, and assurance boundary. Do not put secrets or unnecessary personal data in filenames or content.

## Report structure

1. Executive conclusion and assurance boundary.
2. Objective, intended users, scope, exclusions, period, and criteria.
3. Method, evidence, sampling, interviews, tools, and limitations.
4. Positive practices and effective controls.
5. Findings sorted by severity, each with ID, severity, criterion, condition, evidence, cause, consequence/risk, recommendation, owner response, due date, and verification.
6. Criteria coverage and exceptions matrix.
7. Residual risk and open decisions.
8. Management response and auditor disposition.
9. Appendix: evidence index, glossary, version/source register, and quality-review result.

Use `verified`, `partly supported`, `unsupported`, `contradicted`, `not tested`, and `out of scope` consistently. Do not use a traffic-light color as the only severity signal. State if the work is a review, assessment, internal audit, or decision-support analysis rather than a regulated opinion.
