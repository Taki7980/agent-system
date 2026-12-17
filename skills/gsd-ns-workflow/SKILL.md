---
name: gsd-ns-workflow
description: "workflow | discuss plan execute verify phase progress"
version: "1.13.0"
allowed-tools:
  - Read
  - Skill
---


Route to the appropriate phase-pipeline skill based on the user's intent.
Sub-skill names below are post-#2790 consolidated targets — `gsd-phase`
absorbs the former add/insert/remove/edit-phase commands and `gsd-progress`
absorbs the former next/do workflow-advance commands. The reclaimed
`gsd-next` target is the state-aware smart-entry launcher, not the retired
workflow-advance command.

| User wants | Read |
|---|---|
| Gather context before planning | Read `../discuss-phase/SKILL.md` |
| Clarify what a phase delivers | Read `../spec-phase/SKILL.md` |
| Create a PLAN.md | Read `../plan-phase/SKILL.md` |
| Execute plans in a phase | Read `../execute-phase/SKILL.md` |
| Verify built features through UAT | Read `../verify-work/SKILL.md` |
| Add / insert / remove / edit a phase | Read `../phase/SKILL.md` |
| Advance to the next logical step | Read `../progress/SKILL.md` |
| Open the state-aware smart-entry launcher | Read `../next/SKILL.md` |
| Offload planning to the ultraplan cloud | Read `../ultraplan-phase/SKILL.md` |
| Cross-AI plan review convergence loop | Read `../plan-review-convergence/SKILL.md` |
| Generate tests for a completed phase | Read `../add-tests/SKILL.md` |
| Design an AI-integration phase | Read `../ai-integration-phase/SKILL.md` |
| Run all remaining phases autonomously | Read `../autonomous/SKILL.md` |
| Execute a trivial task inline | Read `../fast/SKILL.md` |
| Plan a phase as a vertical MVP slice | Read `../mvp-phase/SKILL.md` |
| Execute a quick task with GSD guarantees | Read `../quick/SKILL.md` |
| Batch several quick-shaped tasks together | Read `../quick-batch/SKILL.md` |

Read the matched sub-skill's SKILL.md and follow its instructions. The `../<name>/SKILL.md` paths in the right column are relative to this skill's own directory.
