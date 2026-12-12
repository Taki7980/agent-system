"""Weekly NotebookLM cookie refresh; cookies expire in 2-4 weeks and the MCP then fails silently."""
import shutil
import subprocess
import sys

nlm = shutil.which("nlm")
if not nlm:
    print("nlm not found on PATH; reinstall: uv tool install --force notebooklm-mcp-cli")
    sys.exit(1)

r = subprocess.run([nlm, "auth", "refresh"], capture_output=True, text=True, timeout=300)
out = (r.stdout + r.stderr).strip()
if r.returncode != 0:
    print(f"nlm auth refresh failed ({r.returncode}); run `nlm login`.\n{out[-1500:]}")
    sys.exit(1)
print("nlm auth refresh ok")
