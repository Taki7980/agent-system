---
name: agent-browser
description: "Fast browser automation CLI for AI agents via CDP. Compact accessibility-tree snapshots (@e refs) in ~200 tokens instead of raw HTML/DOM bloat."
version: 0.26.0
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [browser, automation, cdp, web, snapshot, e2e, ui-testing, token-saver]
    category: software-development
---

# agent-browser CLI (v0.26.0)

Fast browser automation CLI designed specifically for AI agents. Interacts with Chrome/Chromium via Chrome DevTools Protocol (CDP). Instead of flooding LLM context with thousands of raw HTML/DOM tokens or heavy vision screenshots, `agent-browser` outputs compact accessibility-tree snapshots with interactive `@eN` references (~200–400 tokens).

## Core Loop

```bash
# 1. Open page
agent-browser open https://example.com

# 2. Inspect interactive elements (@e refs)
agent-browser snapshot -i

# 3. Act on refs from snapshot
agent-browser click @e1
agent-browser fill @e2 "search query"
agent-browser press Enter

# 4. View console logs or capture screenshot
agent-browser console
agent-browser screenshot output.png

# 5. Close browser session
agent-browser close
```

## Essential Commands

- `agent-browser open <url>`: Navigate to URL.
- `agent-browser snapshot -i`: Interactive elements only (preferred for agents).
- `agent-browser snapshot -i -u`: Include link URLs.
- `agent-browser click <ref|selector>`: Click element.
- `agent-browser fill <ref> <text>`: Clear input and fill text.
- `agent-browser press <key>`: Send keypress (e.g., `Enter`, `Tab`, `Control+a`).
- `agent-browser get text <ref>`: Extract visible text of an element.
- `agent-browser console`: View browser console logs.
- `agent-browser errors`: View page JS errors.
- `agent-browser screenshot [path]`: Capture rendered screenshot.
- `agent-browser close`: Close the browser daemon session.

## Windows & Profile Notes

On Windows, `agent-browser` is on PATH via `~/.local/bin/agent-browser.cmd` (forwards to `agent-browser-win32-x64.exe`).
Always call `agent-browser close` when test workflows finish to release browser and socket handles.
