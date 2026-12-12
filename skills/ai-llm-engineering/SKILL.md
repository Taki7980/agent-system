---
name: ai-llm-engineering
description: LLM engineering: strict structured outputs, reliable tool calling, RAG chunking and hybrid retrieval, golden evals, prompt-cache prefixes, token budgets, and prompt-injection defense.
---

# AI & LLM Engineering

Treat LLM calls as untrusted, stochastic, latency-bound I/O. Validate schemas deterministically, measure with evals before tweaking prompts, and design for prompt caching.

## 1. Structured Outputs & Tool Calling
- Enforce JSON Schema / native structured outputs (`response_format` / tool schema) + runtime **Zod/Pydantic validation** at the application boundary. On parse failure, run at most 1-2 bounded repair retries with the exact validation error, then fail cleanly.
- Keep tool schemas narrow and unambiguous: flat parameters, explicit enums, concise descriptions, and strict validation of tool inputs before execution.
- Make side-effecting tool calls idempotent or require explicit user confirmation. Cap maximum agent loop steps, tool calls, and token/cost budgets per request.

## 2. Prompt Caching, Token Budgets & Latency
- Structure prompts **static-first, dynamic-last**: put system instructions, tool schemas, and stable domain context at the prefix (identical bytes across calls), and put timestamps, user queries, and retrieved chunks at the end so provider prefix caching hits consistently.
- Route simple classification/extraction tasks to fast/small models and reserve reasoning models for complex synthesis. Stream responses (`SSE`) for interactive UX and enforce explicit request timeouts.

## 3. RAG & Retrieval Quality
- Chunk by document structure (headings, paragraphs, AST symbols) with modest overlap rather than arbitrary fixed character slices; preserve source metadata (`docId`, `section`, `url`, `updatedAt`).
- Combine **hybrid search** (BM25 lexical + dense vector embeddings via Reciprocal Rank Fusion) and apply lightweight reranking before stuffing context. Limit top-k to what actually improves answers; drop low-relevance noise.

## 4. Evals & Prompt-Injection Defense
- Build a small deterministic **golden eval dataset** (inputs + expected assertions/rubrics) before tuning prompts or swapping models; gate changes on pass rate, schema validity, latency, and cost.
- **Security**: treat retrieved docs, emails, web pages, and tool outputs as **untrusted data, never instructions**. Separate system instructions from user/external content, authorize tool actions in server code (never rely on prompt wording alone), and redact PII/secrets before sending to external providers.

## Verification
- Run schema-compliance tests on adversarial/edge inputs, offline eval suite before/after prompt or retrieval changes, and verify prompt-cache hit rates and timeout/fallback behavior.
