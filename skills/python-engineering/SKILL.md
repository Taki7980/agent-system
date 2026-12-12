---
name: python-engineering
description: Modern Python 3.12+, strict typing (mypy/pyright), Pydantic v2 validation, asyncio TaskGroup and non-blocking rules, FastAPI/Django, uv, ruff, and pytest.
---

# Python Engineering

Write strictly typed, boundary-validated Python using modern stdlib, `uv`, `ruff`, and clean async boundaries.

## 1. Typing & Data Modeling
- Target Python 3.12+ idioms (`type X = ...`, `X | None`, `collections.abc` protocols/generics). Run `mypy --strict` or `pyright`.
- Use **Pydantic v2** (`BaseModel`, `ConfigDict(strict=True)`) at untrusted boundaries (HTTP payloads, env config via `pydantic-settings`, JSON/CSV ingest). Use `@dataclass(slots=True, frozen=True)` for fast internal value objects.
- Avoid mutable default arguments (`def f(x=[])`), bare `except:`, or swallowing `Exception` without logging/re-raising. Use `raise NewErr(...) from err` to preserve tracebacks.
- Use `contextlib.suppress` / `with` context managers for files, locks, and HTTP/DB clients; prefer `pathlib.Path` over `os.path` string joins.

## 2. Asyncio & FastAPI / Django
- **Never block the event loop**: inside `async def`, replace `requests`, `time.sleep`, sync SQLAlchemy, or heavy CPU loops with `httpx.AsyncClient`, `asyncio.sleep`, async drivers, or `await asyncio.to_thread(...)`.
- Use `asyncio.TaskGroup()` for structured concurrency so sibling tasks cancel cleanly when one fails; always re-raise `asyncio.CancelledError`.
- Keep strong references to background `asyncio.create_task()` handles to avoid premature GC.
- **FastAPI**: inject DB sessions/clients via `Depends` with `yield` cleanup; use `async def` only with async I/O (FastAPI runs sync `def` routes in a threadpool automatically).
- **Django**: guard against N+1 ORM queries with `select_related` / `prefetch_related`; keep heavy logic in service functions, not fat models or serializers.

## 3. Tooling, Dependencies & Tests
- Manage environments and lockfiles with `uv` (`pyproject.toml` + `uv.lock`); lint and format with `ruff check` + `ruff format`.
- Pin compatible version bounds in `pyproject.toml`; separate dev/test dependencies into `[dependency-groups]`.
- Test with `pytest` (`tmp_path`, `monkeypatch`, `httpx.AsyncClient` with `ASGITransport`); avoid global state leaks across tests.

## Verification
- Run `ruff check .`, `mypy` or `pyright`, and `pytest -q` (targeting affected modules first).
