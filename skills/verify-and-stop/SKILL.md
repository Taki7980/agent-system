---
name: verify-and-stop
description: Prove existing work meets acceptance conditions without expanding scope. Use for validation-only tasks, completion checks, focused gate runs, and last-mile proof.
---

# Verify and stop

Translate acceptance conditions into smallest sufficient proof set.

- Reuse still-current results with matching repository state.
- Run focused checks before wider gates.
- Distinguish pass, fail, unavailable, and blocked exactly.
- Run focused tests separately from application builds: Go builds exclude test files, so a successful build does not prove tests compile or pass.
- If a read-only reviewer cannot execute SSH, supply captured source excerpts and actual command outcomes instead of relaxing its controls; label its review as evidence-based, not independent execution.
- Confirm fallback reachability at production call sites, not just inside helpers: early error returns can make a claimed outage fallback unreachable.
- Do not edit product code unless verification request includes fixes.
- Do not add polish, cleanup, or unrelated tests after criteria pass.

Stop immediately when acceptance proof is complete. Report commands, results, and unresolved risk only.
