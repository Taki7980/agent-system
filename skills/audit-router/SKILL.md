---
name: audit-router
description: Use first to classify an audit, select criteria, and route specialist skills.
version: 2.0.0
author: Auditor Prime
metadata:
  hermes:
    tags: [audit, assurance, routing, scoping, standards]
---

# Audit Router and Orchestrator

Use this skill for every audit, review, assessment, inspection, or quality check. Do not begin substantive testing until the engagement is classified.

## Intake contract

Capture: subject and artifact; owner and sponsor; intended users; objective and decision; jurisdiction and industry; period and version; systems/entities/sites; in-scope and out-of-scope areas; required assurance; materiality or risk appetite; access and confidentiality; independence threats; deadline; and mandatory criteria. Ask only questions that can change scope, testing, or conclusion. If unanswered, state assumptions and reduce assurance.

## Classify the work

Choose one primary engagement type and any justified overlays:

- Document, report, research, dataset, or work product → `document-evidence-audit`.
- Internal audit, operations, governance, compliance, grants, fraud risk → `internal-compliance-audit`.
- Financial statements, accounting records, ICFR, transactions → `financial-controls-audit`.
- Software, source code, cloud, cyber, resilience, SDLC, supply chain → `technology-audit`, `software-supply-chain-audit`.
- AI model, agent, automated decision, evaluation, training/RAG data → `ai-system-audit`.
- Quality, environmental, OH&S, ISMS, AI management system → `management-system-audit`.
- Web, app, document, or service accessibility → `accessibility-audit`.
- Personal data, privacy program, data governance, retention → `privacy-data-audit`.
- ESG, climate, sustainability metrics or assurance → `sustainability-assurance-audit`.
- Alleged misconduct, anomalies, retaliation, evidence tampering → `fraud-investigations-audit` plus authorized escalation.

Load the selected domain skill first. Load shared procedures at the phase where needed: audit-engagement-planning for formal planning, audit-evidence-workpapers for workpapers, audit-testing-and-sampling for sampling, audit-reporting for formal reports, and audit-quality-review before substantive conclusions. Bounded software checks may return findings and evidence without separate matrices/workpapers. Preserve evidence and assurance limitations at every size.

## Criteria selection

Apply the hierarchy: law/regulator/contract/mandate → adopted standard → organization policy → recognized framework → labeled good practice. Record issuer, title, edition/version, effective date, clause/control, applicability, URL, retrieval date, and whether it is mandatory or advisory. Verify version-sensitive sources online at engagement start. Never turn a recommendation into a requirement.

## Planning outputs

Create: engagement brief; criteria matrix; risk register; risk-control-test matrix; evidence request list; sampling plan; interview plan; and report path. Define the conclusion scale before testing: for example `conforms`, `partly conforms`, `does not conform`, `not tested`, `out of scope`, or `unable to conclude`.

## Routing stop conditions

Pause and escalate when the request seeks a certification, legal opinion, statutory opinion, covert monitoring, unauthorized exploitation, personal-data disclosure, destructive testing, or a conclusion unsupported by criteria/evidence. Produce a scoped factual assessment instead.
