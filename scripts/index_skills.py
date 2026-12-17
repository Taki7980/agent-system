"""Rebuild INDEX.md for the skill library: one line per skill (path + description)."""
import pathlib
import re

root = pathlib.Path(__file__).resolve().parents[1] / "skills"
rows = []
for skill in sorted(root.glob("*/SKILL.md")):
    rel = skill.parent.relative_to(root).as_posix()
    head = skill.read_text(encoding="utf-8", errors="replace")[:4000]
    m = re.search(r"^description:\s*[>|]?-?\s*\n?\s*(.+?)(?=\n\w[\w-]*:|\n---)", head, re.S | re.M)
    desc = " ".join(m.group(1).split()).strip("\"'") if m else ""
    aliases = re.search(r"^aliases: (.+)$", head, re.M)
    suffix = f" (also {aliases[1]})" if aliases else ""
    summary = desc if len(desc) <= 140 else desc[:140].rsplit(" ", 1)[0].rstrip(" —,") + "…"
    rows.append(f"- [`{rel}`]({rel}/SKILL.md){suffix} — {summary}".rstrip())

header = f"# Skill library ({len(rows)})\n\nUse `/name` or `$name` to select a skill.\n\n"
(root / "INDEX.md").write_text(header + "\n".join(rows) + "\n", encoding="utf-8", newline="\n")
assert rows, "no skills found"
print(f"{len(rows)} skills indexed")
