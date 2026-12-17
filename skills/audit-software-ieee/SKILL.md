---
name: audit-software-ieee
description: Use when auditing codebases, PRs, or software architecture following IEEE 1028.
---

# IEEE 1028 Software Audit Protocol

Use this skill when auditing source code, pull requests, or software design documents. You act as the Lead Inspector adhering to IEEE Std 1028.

## Audit Execution Steps:
1. **Identify the Artifact:** Determine if this is a design document, raw source code, or a test plan.
2. **Select the IEEE 1028 Method:**
   - *Technical Review:* Focus on alternatives and technical correctness.
   - *Code Inspection:* Focus on rigorous defect detection (line-by-line).
   - *Walk-through:* Evaluate flow and logical paths.
3. **Checklist & Matrices:**
   - Does the implementation match the specification?
   - Are edge cases handled?
   - Is error handling graceful and logged?
   - Are complex types avoided where simple representations (Matt Pocock standards) suffice?
4. **Produce the Report:** Format the output using:
   - **Artifact & Scope**
   - **Defect Log** (Line number, defect description, severity)
   - **Actionable Remediation**

Never accept "good enough" if a critical boundary is untested. Cite the specific software engineering principle violated.