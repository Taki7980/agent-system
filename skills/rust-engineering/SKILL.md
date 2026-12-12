---
name: rust-engineering
description: Idiomatic Rust: ownership and borrow design, avoiding excess clones, Result with thiserror/anyhow, Tokio Send and spawn_blocking, clippy strictness, and unsafe SAFETY.
---

# Rust Engineering

Model invariants in the type system so invalid states cannot compile, keep ownership clear, and never block async executors.

## 1. Ownership, Borrowing & Types
- Accept borrowed slices/views (`&str`, `&[T]`, `impl AsRef<Path>`) at function boundaries; take ownership (`String`, `Vec<T>`) only when the callee genuinely stores or consumes the value.
- Do not fight the borrow checker with reflexive `.clone()` or `Rc<RefCell<...>>`: split structs into disjoint fields, pass shorter-lived borrows, or return owned indices/handles.
- Encode state transitions via enums and newtypes (`struct UserId(Uuid);`) instead of raw strings/booleans.
- Avoid `.unwrap()` and `.expect()` in production/library paths; propagate errors via `?` or match explicitly. Reserve `.expect("reason invariant holds")` only for provably impossible cases.

## 2. Error Handling
- **Libraries**: define typed error enums with `thiserror` (`#[derive(Debug, thiserror::Error)]`), avoiding opaque string errors.
- **Binaries / services**: use `anyhow::Result` / `.with_context(|| ...)` at boundaries for rich diagnostic chains.

## 3. Async (Tokio) & Concurrency
- **Never block a Tokio worker thread**: move sync file I/O (`std::fs`), blocking DNS/FFI, or CPU-heavy work into `tokio::task::spawn_blocking`.
- Do not hold `std::sync::Mutex` guards across `.await` points (use short critical-section scopes or `tokio::sync::Mutex` only when locking across I/O).
- Avoid holding `RwLock`/`Mutex` while awaiting external I/O to prevent deadlocks and task starvation.

## 4. Unsafe & FFI
- Avoid `unsafe` unless required for FFI or proven hot-path bottlenecks. Isolate `unsafe` inside minimal safe wrappers, assert preconditions at the entry boundary, and write an explicit `// SAFETY: ...` comment explaining every invariant relied upon.

## Verification
- Run `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, and `cargo test` (plus `cargo test --doc` if docs contain examples). Run `miri` or sanitizers on `unsafe` code when available.
