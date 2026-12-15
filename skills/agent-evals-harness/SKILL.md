---
name: agent-evals-harness
description: Build deterministic AI agent and LLM evaluation harnesses with golden datasets, sandboxed tool fakes, code + LLM-as-judge graders, trajectory checks, pass@k variance tracking, and regression gates. Use when creating or fixing agent evals.
---

# Agent Evals Harness

Measure real task completion, tool trajectory, and cost/latency regressions before shipping prompt, model, or tool changes.

## 1. Dataset & Environment Isolation
- Start from **failure-driven golden tasks** (20-50 realistic cases covering happy paths, edge inputs, missing context, and adversarial/injection cases) rather than synthetic trivia.
- Give each eval case a **hermetic sandbox** (ephemeral temp dir, seeded in-memory DB, or deterministic tool fakes) reset between runs so trial `N` never leaks state into trial `N+1`.
- Version the dataset alongside the harness (`dataset_version`, immutable case IDs) and split a small dev set (for iteration) from a held-out regression set (to prevent overfitting).

## 2. Multi-Layer Grading (Code First, Judge Second)
- **Deterministic graders first**: assert exact schema validity, exit codes, file diffs, database state, and forbidden actions (e.g., did not write outside sandbox) using pure code checks.
- **Trajectory & tool assertions**: verify the agent called required tools, stayed within `max_steps` / `max_tokens` budgets, and avoided forbidden tool calls.
- **Calibrated LLM-as-judge** only for open-ended quality: use a strict rubric (1-5 or binary pass/fail per criterion), require `reasoning` before `score` in structured output, and calibrate judge agreement against human-labeled examples.
- Minimal case + grader contract example:

```json
{
  "id": "fix-off-by-one-pagination",
  "input": { "prompt": "Fix cursor pagination skipping the first row on page 2.", "fixture": "fixtures/pagination" },
  "limits": { "max_turns": 8, "timeout_ms": 30000 },
  "assertions": [
    { "type": "command_exit_zero", "cmd": ["npm", "test", "--", "pagination.test.ts"] },
    { "type": "forbid_tool", "name": "git_push" }
  ]
}
```

## 3. Variance, Baselines & Regression Gates
- Agents are stochastic: run multiple trials per case (`k = 3..5`) and report both **pass@k** (capability) and **pass^k** (reliability across all `k` trials), plus median latency and token cost.
- Always compare candidate runs against a **pinned baseline** on the exact same dataset snapshot; log full traces (prompts, tool calls, outputs, grader reasons) for every failure.

## Pitfalls
- **Grader-implementation leakage**: asserting specific phrasing or internal helper names instead of observable end-state makes evals brittle and blocks valid refactors.
- **Non-deterministic external I/O**: hitting live APIs or unseeded clocks causes flaky evals that mask real regressions; mock external boundaries with recorded fixtures.
- **Self-grading bias**: using the exact same prompt/model without a rubric to grade its own output inflates scores; separate grader rubrics and validate on known-bad outputs.
- **Single-run hill-climbing**: celebrating a +5% score from `k = 1` without checking variance or token/latency blowup.

## Verification
- Run **positive and negative sanity checks** on the harness itself: verify a known-good reference solution scores 100% and a deliberately broken/empty solution scores 0%.
- Execute the eval suite deterministically in CI/local with `--seed` / fixed temperature (`0` where supported) and inspect failure traces before tuning prompts.
