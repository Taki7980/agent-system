---
name: judge
description: Invoke Claude Code CLI Opus 5.5 (low effort) as Supreme Court Judge when Hermes is confused, stuck in a loop, or needs a final binding verdict.
---

# Supreme Court Judge (Claude Code CLI Opus 5.5, low effort)

Use the Judge strictly as an **out-of-band adjudicator and evaluator**.

## Architecture & Authority
- **Presiding Judge:** Claude Code CLI Opus 5.5 (low effort, set by CLAUDE_CODE_PROVIDER_EFFORT) holds exclusive judicial authority and tool access. It is the sole model that issues binding verdicts (`APPROVED`, `REVISE`, `REJECTED`).
- **Advisors (Amicus Curiae):** Gemini 3.8 Flash (agy, medium via OmniRoute), OmniRoute auto/best-reasoning and DeepSeek V4.1 Flash (OpenCode free) run in parallel to surface blind spots, edge cases, and risk warnings. They cannot issue verdicts, have no vote, and have no veto power.
- **Verification Workflow:** If the main judge might miss something, advisors flag potential concerns. The presiding judge uses read-only tools to verify those claims against actual files and test outputs, incorporates confirmed issues into directives, dismisses ungrounded advice, and issues the definitive ruling.

## When to Consult the Judge
1. **Deadlock / Confusion:** Hermes is oscillating between hypotheses or stuck in a repeated failure loop.
2. **Conflicting Recommendations:** Two specialists or architectural designs propose incompatible approaches.
3. **High-Stakes Final Verdict:** Irreversible decisions, core trust boundary changes, or critical trade-offs requiring definitive judicial arbitration.

## When NOT to Consult the Judge
- Routine code edits, lint errors, basic testing, or standard specialist tasks.
- The judge never passes judgment on small micro-steps. Only on the final verdict.

## Invocation

### 1. Via Python Helper (Fastest, cleanest token output)
```bash
python ~/AppData/Local/hermes/scripts/hermes_judge.py -c "Dilemma: Approach A (Kafka) vs Approach B (RabbitMQ). Constraints: Local low latency, minimal ops burden. Options: ..."
```

Or with a temporary case file:
```bash
python ~/AppData/Local/hermes/scripts/hermes_judge.py -f "~/AppData/Local/hermes/cache/scratch/case_summary.txt"
```

### 2. Via Hermes Profile CLI
```bash
hermes -p judge chat --oneshot --query "..."
```

## Expected Verdict Output
The Judge returns:
- **Case Summary:** 1-2 sentence framing.
- **Ruling:** Definite, binding choice.
- **Ratio Decidendi:** Technical rationale.
- **Directives for Hermes:** Concrete execution checklist to resume work.
