---
name: testing-engineering
description: Pragmatic testing pyramid, Vitest/Jest/pytest/go test/Playwright patterns, fakes vs mocks, deterministic clocks and seeds, flaky test fixes, and behavior assertions.
---

# Testing Engineering

Write the fewest tests that prove real behavior, catch regressions at the right boundary, and run fast and deterministically.

## 1. Choose the Right Test Layer
- **Unit tests**: pure domain logic, parsers, state machines, edge cases, invariants. Zero network/DB/filesystem.
- **Integration tests**: DB queries, migrations, serialization, auth middleware, API routes against real DB/containers or in-memory SQLite/test DBs. Catch ORM, SQL, and wiring bugs unit mocks hide.
- **Contract tests**: validate API/event schemas (OpenAPI, Zod, Protobuf) between producer and consumer.
- **E2E tests (Playwright/Cypress)**: 3-10 critical user journeys only (auth, checkout, core workflow). Never test edge-case permutations via browser E2E.

## 2. Fakes Over Mocks, Behavior Over Implementation
- Assert **observable outcomes** (return values, HTTP responses, DB rows, DOM roles/text, emitted events), never internal helper call counts or private state.
- Never write tautological tests that mirror the implementation or mock the unit under test.
- Prefer real local implementations or lightweight **in-memory fakes** (fake clock, fake storage, local HTTP test server/MSW) over deep mock chains (`vi.mock` / `unittest.mock` stacking). When mocking external HTTP/SDKs, pin fixtures to real contract payloads.

## 3. Stack Patterns & Determinism
- **Vitest / Jest**: isolate module state (`vi.clearAllMocks()`), use `vi.useFakeTimers()` for TTL/debounce/retry logic, clean up DOM (`testing-library` queries by role/label, never brittle CSS selectors).
- **pytest**: scope fixtures narrowly (`function` default, `session` for read-only DB schema + transaction rollback per test), use `@pytest.mark.parametrize` for boundary matrices, `tmp_path` for files, `monkeypatch` for env.
- **Go (`go test`)**: table-driven subtests (`t.Run`), `t.Helper()`, `t.TempDir()`, `httptest.NewServer`, always verify concurrency with `go test -race`.
- **Playwright**: use web-first assertions (`await expect(locator).toBeVisible()`), `getByRole`/`getByLabel`, unique per-test data; never use fixed `waitForTimeout(ms)`.

## 4. Eliminating Flaky Tests
- Root causes of flakiness: real wall-clock timers, random seeds without logging, shared mutable globals/DB state, fixed ports (`:3000` -> use `:0`/ephemeral), async race conditions (`sleep` instead of waiting on condition/signal).
- Fix flakiness at the source; never wrap flaky assertions in blind retries unless isolating external network flake.

## Verification
- Verify new tests **fail** before the fix (or fail if behavior breaks) and pass after.
- Run the narrowest affected test file first, then the package/suite gate (`--race`, typecheck, coverage on changed critical paths).
