---
name: token-saver-workflow
description: Use when workflow is token-heavy. Cut bloat safely.
version: 1.0.0
author: Hermes Agent + Nous Research
license: MIT
metadata:
  hermes:
    tags: [tokens, context, prompts, cache, efficiency, workflow]
    related_skills: [caveman-compress, caveman-stats, hermes-agent]
---

# Token Saver Workflow

## When to Use

Use when a session is large, tool-heavy, repetitive, or cache-unfriendly. Goal: keep quality high, cut prompt bloat, and avoid re-reading the same context.

## 1) Find the waste

Look for the biggest token sinks:
- giant handoffs / compaction blocks
- long tool outputs pasted back into chat
- full-file rereads when only a slice is needed
- repeated searches for the same facts
- verbose progress chatter
- re-asking the same plan in multiple turns

If session stats are available, check them first. If not, inspect the transcript and recent tool outputs.

## 2) Cut context, not signal

Prefer:
- fresh session for a new topic
- concise handoff with only active facts
- targeted `read_file` offsets instead of full-file dumps
- `search_files` for discovery before `read_file`
- short line-range excerpts over whole documents
- `web_extract` with a tight `char_limit`
- one clear task per turn
- structured summaries instead of raw logs

Avoid:
- re-sending old compaction blocks
- copying full tool output into assistant replies
- broad web searches when a known doc URL exists
- parallel calls that depend on each other
- repeated rereads of files that already proved the point

## 3) Keep the prefix stable

To preserve cache value:
- keep the system/context files stable
- avoid changing tool definitions or the task framing mid-run
- do not restate the same requirements in new wording every turn
- reuse the same session until the topic changes materially

## 4) Batch smartly

Batch only independent reads/searches.
Good:
- read several unrelated files in parallel
- search multiple keywords in parallel
- fetch a docs page and a local file at the same time

Bad:
- read a file, then reread the same file without new evidence
- search the web broadly, then search the same topic again without narrowing
- paste long context into chat when the file path would do

## 5) Preserve quality

Token saving must not lower correctness.
Keep these checks:
- verify the actual code path, not memory
- run focused tests or syntax checks after edits
- confirm user-visible behavior when the change touches UI or I/O
- if a result is uncertain, say so directly

## 6) Reuse what you learn

If a token-saving pattern worked well:
- save it as a skill
- keep it short
- include exact commands or lookup paths
- note the failure mode it prevents

## Quick checklist

Before a heavy turn, ask:
- Can I reuse existing context?
- Can I read a smaller slice?
- Can I search before I open the file?
- Can I batch independent lookups?
- Can I summarize instead of paste?
- Can I start a fresh session for a new topic?

## Output style

When using this skill, reply with:
- the waste source
- the smallest fix that preserves quality
- the verification step
