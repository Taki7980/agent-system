"""Rebuild INDEX.md for the archived skills: one line per skill (path + description)."""
import pathlib
import re

root = pathlib.Path.home() / ".agents" / "skills-archive" / "hermes"
rows = []
for skill in sorted(root.rglob("SKILL.md")):
    rel = skill.parent.relative_to(root).as_posix()
    # nested SKILL.md inside another skill is that skill's material, not a separate entry
    if any((p / "SKILL.md").exists() for p in skill.parent.parents if root in p.parents):
        continue
    head = skill.read_text(encoding="utf-8", errors="replace")[:4000]
    m = re.search(r"^description:\s*[>|]?-?\s*\n?\s*(.+?)(?=\n\w[\w-]*:|\n---)", head, re.S | re.M)
    desc = " ".join(m.group(1).split()).strip("\"'") if m else ""
    rows.append(f"- `{rel}`: {desc[:140]}")

header = (
    "# Archived Hermes skills\n\n"
    "Not loaded by any tool. Grep this file for a keyword, then read `<path>/SKILL.md`.\n"
    "Profile notes: `_profiles/`. Plans and audit reports: `_plans/`.\n\n"
)
(root / "INDEX.md").write_text(header + "\n".join(rows) + "\n", encoding="utf-8", newline="\n")
assert rows, "no skills found"
print(f"{len(rows)} skills indexed")
