---
name: systematic-debugging
description: Find root causes before fixing technical failures.
version: 2.0.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [debugging, root-cause, investigation]
    related_skills: [test-driven-development]
---

# Systematic debugging

1. Reproduce exact symptom with smallest reliable command or probe. If reproduction is unsafe or impossible, gather missing evidence and state unknowns.
2. Read complete error and relevant recent changes. Trace callers and data across failing boundary until expected and actual behavior first diverge.
3. Form smallest falsifiable hypothesis. Test one variable with cheapest decisive probe; do not stack speculative fixes.
4. Fix shared root cause with smallest change. Add one focused regression check when it can catch recurrence.
5. Re-run repro, focused checks, and adjacent checks proportional to blast radius. Inspect diff before claiming success.

## Stop loop

After three materially different failed fix attempts without new evidence, stop editing. Re-establish facts, assumptions, failing boundary, unknowns, and whether system model or architecture is wrong. Discuss required scope expansion before another fix.
