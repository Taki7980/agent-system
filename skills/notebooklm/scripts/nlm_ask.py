"""Ask a NotebookLM notebook and print only the answer text.

`nlm notebook query` returns the answer plus every cited passage (often 50 KB+).
This keeps the answer and drops the passages, so a query costs ~1-2k tokens.

Usage: python nlm_ask.py <notebook-id-or-alias> "<question>" [--cites]
  --cites  keep the [n] citation markers in the answer
"""
import json
import re
import shutil
import subprocess
import sys


def main() -> int:
    args = [a for a in sys.argv[1:] if a != "--cites"]
    if len(args) != 2:
        print(__doc__)
        return 2
    nlm = shutil.which("nlm")
    if not nlm:
        print("nlm not on PATH. Install: uv tool install notebooklm-mcp-cli")
        return 1
    r = subprocess.run([nlm, "notebook", "query", args[0], args[1], "--json"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=600)
    out = r.stdout.strip()
    try:
        data = json.loads(out[out.index("{"):])
    except ValueError:
        # not JSON: an auth or quota error; show its tail so the caller can act on it
        print((out or r.stderr.strip())[-1500:])
        return r.returncode or 1
    answer = data.get("answer", "")
    if "--cites" not in sys.argv:
        answer = re.sub(r" ?\[\d+(?:[-, ]+\d+)*\]", "", answer)
    sys.stdout.reconfigure(encoding="utf-8")
    print(answer)
    if data.get("conversation_id"):
        print(f"\n(conversation-id for follow-ups: {data['conversation_id']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
