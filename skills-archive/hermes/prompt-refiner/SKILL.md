---
name: prompt-refiner
description: Deterministic background prompt refinement using local GLM-5.3-flash-free / OmniRoute proxy.
---

# Prompt Refiner Workflow

## Trigger Conditions
Use background prompt refinement ONLY when:
1. The user's input is a work-related task (coding, architecture, debugging, automation, pipeline setup).
2. The user's prompt is underspecified (lacks explicit constraints, architecture details, edge-case criteria, or implementation boundaries).

Do NOT refine when:
- Prompt is short (<15 chars) or a confirmation/continuation ("yes", "go", "continue", "next", "done").
- User provides explicit commands or requests raw output (`raw:`, `/help`, etc.).
- Prompt already contains structured XML tags or detailed architectural specs.
- The missing information is a business/auth secret that only the user can answer (ask the user via `clarify` instead).

## Refinement Execution
Execute refinement in the background via:
```bash
python ~/AppData/Local/hermes/scripts/refine_prompt.py "<raw_user_prompt>"
```
Or via HTTP POST to:
`http://127.0.0.1:20130/v1/refine` with payload `{"prompt": "<raw_user_prompt>"}`.

## Inviolable Output Rule
**DO NOT SEND THE REFINED PROMPT BACK TO THE USER.**
The user must NEVER see the raw XML prompt packet, `<refined_prompt>`, or `<refined_specification>`.
Immediately use the refined specification internally to execute the steps, write the code, run verifications, and deliver the completed result directly to the user.
