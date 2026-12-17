---
name: hermes-health-audit
description: Rapid security, dependency, database integrity, and model quota health check for Hermes Agent installation.
---

# Hermes Health Audit

Run bounded diagnostics to inspect Hermes Agent's local health, active model connectivity, quota limits, dependency security, and SQLite storage integrity.

## Rapid Health Audit Workflow

### 1. Core System & Version Check
```bash
hermes --version
hermes doctor
```

### 2. Dependency Vulnerability Audit
Inspect npm dependencies across root and workspace directories:
```bash
cd "~/AppData/Local/hermes/hermes-agent" && npm audit --omit=dev --json
```
Key high-risk dependencies to monitor:
- `zod`: Look for GHSA-mrhx-c7xc-m3w5 (DoS on oversized collections; fixed in >= 4.6.6).
- `undici`: Look for GHSA-9fm3-97px-rjf6 (WebSocket DoS) and GHSA-55wc-3pg8-jfw6.

### 3. Model Liveness and Quota Smoke Test
Test local bridge endpoints with minimal token consumption (10-50 tokens):
```bash
python -c "
import os, dotenv, httpx
env = dotenv.dotenv_values(os.path.expanduser('~/AppData/Local/hermes/.env'))
key = env.get('HERMES_CUSTOM_OMNIROUTE_API_KEY') or env.get('HERMES_CUSTOM_LOCALHOST_20128_API_KEY')
for p, u, k, m in [
  ('Omniroute', 'http://localhost:20128/v1', key, 'agy/gemini-3.8-flash-medium'),
  ('Omniroute', 'http://localhost:20128/v1', key, 'codex/gpt-6-luna-medium'),
  ('OpenCode', 'http://localhost:20140/v1', 'opencode-local', 'opencode/deepseek-v4.1-flash-free')
]:
  try:
    r = httpx.post(f'{u}/chat/completions', headers={'Authorization': f'Bearer {k}'}, json={'model': m, 'messages': [{'role': 'user', 'content': 'ping'}], 'max_tokens': 10}, timeout=10)
    print(p, m, r.status_code, 'OK' if r.status_code==200 else r.text[:80])
  except Exception as e:
    print(p, m, 'ERROR', e)
"
```
*(Note: 'opencode-local' is the local mock authorization header expected by the OpenCode loopback daemon).*

### 4. Database Quick Check
Verify SQLite `state.db` status without locks:
```bash
python -c "
import os, sqlite3
c = sqlite3.connect(os.path.expanduser('~/AppData/Local/hermes/state.db'))
print('PRAGMA quick_check:', c.execute('PRAGMA quick_check;').fetchone()[0])
"
```

## Remediation Guidelines
1. **Model 401/402/429:** Specialists already run Codex via OmniRoute; free OpenCode is opt-in only. On Codex/agy 429 or 401, check `omniroute providers list` and the profile's `fallback_providers` (native `gemini` first).
2. **Npm Security Alerts:** Run targeted non-breaking updates via `npm update <package>` or keep untrusted input validated at tool boundary.
3. **Database Bloat:** If `state.db` exceeds 500MB, stop Hermes first. Perform a WAL-safe backup: run `PRAGMA wal_checkpoint(TRUNCATE);` and copy the file, or execute `VACUUM INTO '<backup_path>';`. Only after the verified backup completes, run `VACUUM;` or prune historical sessions. Never run VACUUM while Hermes processes are running.
