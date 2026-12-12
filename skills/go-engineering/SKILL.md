---
name: go-engineering
description: Idiomatic Go: context propagation, goroutine ownership and leak prevention, errgroup vs mutex, error wrapping (%w/Is/As), small interfaces, -race tests, and pprof.
---

# Go Engineering

Keep Go code explicit, race-free, and straightforward: clear ownership, shallow error handling, and small consumer-owned interfaces.

## 1. Error Handling & Interfaces
- Accept interfaces, return concrete structs. Define small (1-3 method) interfaces at the **consumer** package, not alongside the implementation.
- Wrap errors with context once at boundaries: `fmt.Errorf("load order %s: %w", id, err)`. Inspect with `errors.Is` / `errors.As`, never string matching (`err.Error()`).
- Use `errors.Join` when aggregating cleanup/batch errors. Never ignore returned errors (`_ = ...`) unless documented why safe.
- Keep `context.Context` as the first parameter of I/O functions (`ctx context.Context`); never store `Context` inside structs.

## 2. Concurrency & Resource Ownership
- **Every goroutine must have an owner and a clear exit path.** Never launch fire-and-forget goroutines without cancellation (`ctx.Done()`), wait groups, or bounded lifecycles.
- Use `golang.org/x/sync/errgroup` (`errgroup.WithContext(ctx)`) for fan-out/fan-in tasks with bounded concurrency (`g.SetLimit(n)`).
- Choose the simplest primitive: `sync.Mutex`/`sync.RWMutex` for protecting shared state/caches, channels for ownership transfer, coordination, or pipelines. Never share loop variables or mutate maps concurrently without synchronization.
- Close HTTP response bodies (`defer resp.Body.Close()`) and DB rows (`defer rows.Close()`, check `rows.Err()`); set explicit `http.Client{Timeout: ...}` and server `ReadHeaderTimeout`/`IdleTimeout`.

## 3. Performance & Project Hygiene
- Preallocate slices when size is known (`make([]T, 0, n)`), use `strings.Builder` in loops, and keep hot paths allocation-light.
- Avoid `init()` side effects and package-level mutable globals; pass dependencies explicitly through constructors.
- Remember Go builds exclude `*_test.go` files: `go build` passing does not mean tests compile!

## Verification
- Run `go vet ./...`, `go test -race ./...` (or targeted package `-run TestName`), and check `go build ./...`. Use `go test -bench=. -benchmem` / `pprof` before optimizing hot paths.
