---
name: performance-engineering
description: Measure-first profiling loop, flamegraphs, CPU/memory/I-O bottlenecks, Core Web Vitals (LCP/INP/CLS), bundle budgets, latency profiling, and regression benchmarks.
---

# Performance Engineering

Never optimize blindly. Measure on realistic data and hardware, fix the dominant bottleneck, and verify improvement with numbers.

## 1. Measure-First Loop
1. **Reproduce & Baseline**: capture p50/p95/p99 latency, throughput, memory RSS/heap, or Lighthouse/Web Vitals under repeatable input.
2. **Profile**: find where time or allocations actually go before changing code.
3. **Hypothesize & Change One Thing**: target the top contributor (Amdahl's Law).
4. **Benchmark & Verify Correctness**: confirm speedup exceeds noise without breaking edge cases or tests.

## 2. Backend, CPU & Memory Profiling
- **Node.js**: `--cpu-prof`, `--heap-prof`, `clinic`/`0x`, `perf_hooks.performance.now()`; check synchronous JSON parsing/regexes/crypto blocking the event loop and growing `Map`/listener leaks.
- **Python**: `py-spy` / `cProfile` / `scalene` / `tracemalloc`; vectorize tight loops or move CPU work off `asyncio` loop.
- **Go**: `go test -bench=. -benchmem`, `pprof` (`cpu`, `heap`, `goroutine`, `block`, `mutex`); preallocate slices (`make(..., 0, n)`), reuse buffers, fix `strings.Builder` vs `+`.
- **Rust**: `cargo bench` (Criterion), `cargo flamegraph`; eliminate unnecessary `.clone()`, allocate outside hot loops, check lock contention.
- **I/O & DB**: batch round-trips (pipelining/bulk queries), eliminate N+1s, stream large payloads instead of buffering entire files in RAM, add timeouts + compression where payload-bound.

## 3. Frontend & Core Web Vitals
- **LCP (<=2.5s)**: preload hero image/font, inline critical CSS, eliminate render-blocking scripts and SSR waterfall fetches, serve responsive AVIF/WebP with explicit dimensions.
- **INP (<=200ms)**: break up long main-thread tasks (>50ms), virtualize long lists, debounce expensive handlers, avoid layout thrashing (interleaving DOM reads/writes).
- **CLS (<=0.1)**: set explicit `width`/`height` or `aspect-ratio` on media/skeletons; never insert content above existing viewport content; animate `transform`/`opacity` only.
- **Bundle Budget**: inspect bundle analyzer, split routes/heavy dependencies (`dynamic import()`), replace bloated utils with tree-shakeable or native APIs.

## Pitfalls & Verification
- Avoid: micro-optimizing cold paths, adding leaky unbounded caches, trading away readability for <1% gain, benchmarking debug builds or warm-vs-cold runs inconsistently.
- Report exact before/after metrics (tool, dataset size, p50/p95, memory, bundle KB) and confirm existing tests still pass.
