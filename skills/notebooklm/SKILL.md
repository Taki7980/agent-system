---
name: notebooklm
description: Use when the user mentions NotebookLM, nlm, a notebook of sources, or wants YouTube videos, long PDFs, many web pages or a research topic digested without reading them into context.
---

# NotebookLM (`nlm` CLI)

NotebookLM reads the sources on Google's side and answers from them with citations. Use it to keep large material out of this context: a 1-hour video or a 300-page PDF costs about 1-2k tokens per question instead of 50k+ to read.

Personal Google account only. Never add work code, work documents, logs or secrets as sources.

## Use it for

- YouTube videos (it reads the transcript), long PDFs, docs sites, many URLs at once.
- Web research: let it find and read 10-80 sources, then ask it questions.
- Reference notebooks you query again across sessions (library docs, a course, a book).
- Deliverables for the user: audio overview, report, slides, mind map, quiz.

Skip it for a single short page (fetch it) or for code in the current repo (search it).

## Core loop

```bash
nlm alias list                                    # reuse an existing notebook first
nlm notebook create "Title"                       # prints the notebook id
nlm alias set <name> <notebook-id>                # short name instead of the UUID
nlm source add <name> --url "<url or YouTube link>" --wait
nlm source add <name> --file "C:/path/doc.pdf" --wait
python ~/.agents/skills/notebooklm/scripts/nlm_ask.py <name> "<question>"
```

Always query through `nlm_ask.py`. Plain `nlm notebook query` also prints every cited passage (50 KB+ per answer). Add `--cites` to keep citation markers. For a follow-up in the same conversation use `nlm notebook query <name> "<q>" --conversation-id <id> --json` only when the earlier answer matters.

Ask for the shape you need: "at most 10 terse bullets, include numbers, skip opinions". One specific question beats one broad one.

## Research a topic

```bash
nlm research start "<topic>" --title "<Notebook title>" --auto-import              # fast: ~30 s, ~10 sources
nlm research start "<topic>" --notebook-id <name> --mode deep --auto-import        # deep: ~5 min, 40-80 sources
```

## Other commands

- `nlm source list <name>`: status 2 = ready, 3 = failed (private or region-blocked video; delete it with `nlm source delete <id> --confirm`).
- `nlm cross query "<question>"`: ask several notebooks at once.
- `nlm audio|report|slides|mindmap|quiz create <name> --confirm`, then `nlm download ...`: studio outputs. These use plan quota: run `nlm usage` first and only when the user asked for one.
- Anything else: `nlm <command> --help`. Do not run `nlm --ai` (47 KB).

## Auth

`nlm login --check` validates the session. On "Cookies have expired" run `nlm auth refresh`; if that fails, ask the user to run `nlm login` (opens their browser). A weekly scheduled task (`NLM_Auth_Refresh`) keeps cookies fresh.

## Do not

- Delete or share notebooks unless asked. Never delete a notebook you did not create in this task.
- Configure the `notebooklm-mcp` server: it loads dozens of tool schemas into every session, and the CLI does the same work.
