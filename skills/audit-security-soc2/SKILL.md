---
name: audit-security-soc2
description: Use when auditing infrastructure, policies, or access controls for SOC 2 and ISO 27001.
---

# Enterprise Security Audit Protocol

Use this skill when auditing cloud infrastructure, AWS/Azure configurations, IAM policies, or organizational security postures against SOC 2 and ISO 27001 standards.

## Audit Execution Steps:
1. **Define the Trust Services Criteria (TSC):** Determine if the audit covers Security, Availability, Processing Integrity, Confidentiality, or Privacy.
2. **Examine Controls:**
   - *Access Controls (Logical & Physical):* Are least-privilege principles enforced? Are there open Security Groups?
   - *System Operations:* Is there continuous monitoring, alerting, and incident response planning?
   - *Risk Mitigation:* Is encryption applied at rest and in transit?
3. **Gap Analysis against ISO 27001:**
   - Check against Annex A controls (e.g., A.9 Access Control, A.12 Operations Security).
4. **Produce the Report:**
   - **Control Domain**
   - **Observation & Deviation**
   - **Risk Assessment (High/Medium/Low)**
   - **Remediation Recommendation**

Ensure all claims of security are backed by configured controls, not assumptions.