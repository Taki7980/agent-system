---
name: doc-render
description: Render documents across PDF, DOCX, PPTX, HTML, LaTeX, and Typst using local tools and ordered fallbacks with strict security validation.
---

# doc-render Skill

## Purpose
Enables any-format document creation with local render tools and fallbacks.

## How to Use
1. Agent consults `references/routing.md` for format→route table.
2. Calls `render.py` with `--format=<fmt>` and source path.
3. Validates output with `validate.py`; if validation fails, uses fallback route.

## Security Rules (MUST refuse)
- Macro‑enabled Office formats: `.docm`, `.xlsm`, `.pptm`, `.dotm`, `.xltm`.
- Remote‑fetching HTML: any `src=`, `href=` or `@import` that points to a non‑local URL must be rejected.
- LaTeX execution must not include `--shell-escape` or `-shell-escape` flags.
- All subprocess calls must use argument arrays only; never `shell=True`.
- LibreOffice must be launched with a temporary user profile directory.

## Windows Pitfalls
- Use `soffice.exe` (full name) when invoking LibreOffice; `soffice` may resolve to a script that fails.
- Quote all `C:/` paths (e.g. `"C:/path/to/file.docx"`).
- Edge/Chromium binary path is version‑specific, locate via `C:/Program Files/Microsoft/Edge/Application/msedge.exe*`.
- Headless CJK or special symbol fonts may be substituted; ensure they are installed or embed fonts.

## Judge Gate
The coordinator will invoke a judge at **COMPLETION** with a manifest of produced artefacts. The docs profile itself must not delegate this step.

## Load Instruction
The skill is auto‑loaded when `doc-render` appears in the profile’s `external_dirs`. The coordinator will ensure this after step S6.

## Reference
See `references/routing.md` for the full format‑to‑route table.
