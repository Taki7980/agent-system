---
name: typescript-react-node
description: Strict TypeScript types, discriminated unions, React state and render hygiene, RSC boundaries, TanStack Query/Zustand patterns, and Node.js async/stream safety.
---

# TypeScript, React & Node.js

Keep types sound without ceremony, keep React state minimal and derived, and keep Node.js event loops unblocked.

## 1. TypeScript
- Enable `strict: true` and `noUncheckedIndexedAccess` where compatible. Ban `any`, `@ts-ignore`, and silencing `as Type` casts.
- Validate external data (API bodies, env vars, `JSON.parse`, URL params) at boundaries with `unknown` + Zod/ArkType instead of asserting types.
- Model finite states with **discriminated unions** (`{ status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; error: string }`) instead of independent booleans (`isLoading`, `isError`, `data?`).
- Use `satisfies` to check object literals while preserving literal key/value inference; let obvious locals and return types infer.

## 2. React & Next.js
- **Derived state over `useEffect`**: compute derived values during render; never mirror props or derive state via `useEffect` + `setState`. Reset state on identity changes with `key={id}`.
- Reserve `useEffect` strictly for synchronizing external systems (DOM APIs, subscriptions, timers), always returning cleanup and respecting `AbortController` against stale fetches.
- State placement: local `useState` -> lifted URL params (shareable filters/pagination) -> TanStack Query (server cache/mutations) -> Zustand (shared client-only UI state).
- Memoize (`useMemo`/`useCallback`/`React.memo`) only when passing props to heavy memoized children or proven by React Profiler. Never mutate state/arrays directly.
- **Server vs Client Components**: keep data fetching, secrets, and heavy dependencies in Server Components; mark `'use client'` only on leaf interactive boundaries.

## 3. Node.js Runtime
- Never block the event loop with `*Sync` file I/O in request handlers, catastrophic regexes, or large synchronous CPU loops.
- Handle async rejection everywhere (`try/catch` in async routes, error middleware, `process.on('unhandledRejection')`).
- Use `pipeline()` (`node:stream/promises`) for streams so backpressure and errors propagate without memory leaks.
- Pass `AbortSignal` into `fetch`, timers, and DB/worker tasks to cancel abandoned work.

## Verification
- Run `tsc --noEmit` (zero errors), linter, and focused component/route unit or integration tests (including loading, error, and abort/cancellation states).
