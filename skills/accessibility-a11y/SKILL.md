---
name: accessibility-a11y
description: WCAG 2.2 AA compliance: semantic HTML before ARIA, keyboard navigation and visible focus, modal focus traps, headings/landmarks, contrast ratios, and reduced motion.
---

# Accessibility (WCAG 2.2 AA)

Build accessibility into semantic structure and keyboard interaction from the start rather than patching ARIA onto divs later.

## 1. Semantic HTML & Landmarks
- Use native controls first: `<button>` for actions, `<a href>` for navigation, `<input>`/`<select>`/`<textarea>` for forms, `<table>` with `<th>` for tabular data. Never use clickable `<div>`/`<span>`.
- Provide one `<main>`, `<header>`, `<nav>`, `<footer>`, and a single logical heading hierarchy (`<h1>` -> `<h2>` -> `<h3>`, never skip levels for visual size).
- Never use `aria-*` to reinvent native behavior when a native element exists ("No ARIA is better than bad ARIA").

## 2. Keyboard Operability & Focus Management
- Every interactive control must be reachable via `Tab`/`Shift+Tab`, operable via `Enter`/`Space` (and `Escape` / Arrow keys for menus, tabs, comboboxes, dialogs).
- Always show a clear `:focus-visible` ring (contrast >= 3:1 against background); never set `outline: none` without a custom visible focus indicator.
- **Modals / Drawers**: trap focus inside while open, move initial focus into the dialog, close on `Escape`, set `aria-modal="true"` + `aria-labelledby`, and **restore focus** to the trigger button on close.
- Provide a "Skip to main content" link at top of page when persistent nav exists.

## 3. Labels, States & Visual Contrast
- Associate every form input with a visible `<label for>` (never placeholder-only labels) and link error messages via `aria-describedby` + `aria-invalid="true"`.
- Icon-only buttons require `aria-label` (or visually hidden text). Decorative icons need `aria-hidden="true"`.
- Announce async status updates (toasts, validation summaries, loading completion) via `aria-live="polite"` (or `role="alert"` for urgent errors).
- Meet contrast floors: **>= 4.5:1** for normal text, **>= 3:1** for large text (>=18pt / 14pt bold), icons, borders, and focus rings.
- **Never convey status by color alone**: pair color with icon, label, or pattern. Support `@media (prefers-reduced-motion: reduce)`.

## Verification
- Navigate the entire modified flow using keyboard only (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Esc`).
- Run `axe-core` / Playwright accessibility assertions or Lighthouse a11y audit; verify 0 critical/serious violations and test at 200% zoom.
