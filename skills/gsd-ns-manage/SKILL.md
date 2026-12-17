---
name: gsd-ns-manage
description: "config workspace | workstreams thread update ship inbox"
version: "1.13.0"
allowed-tools:
  - Read
  - Skill
---


Route to the appropriate management skill based on the user's intent.
`gsd-config` (settings + advanced + integrations + profile) and `gsd-workspace`
(new + list + remove) are post-#2790 consolidated entries.

| User wants | Read |
|---|---|
| Configure GSD settings (basic / advanced / integrations / profile) | Read `../config/SKILL.md` |
| Manage workspaces (create / list / remove) | Read `../workspace/SKILL.md` |
| Manage parallel workstreams | Read `../workstreams/SKILL.md` |
| Continue work in a fresh context thread | Read `../thread/SKILL.md` |
| Pause current work | Read `../pause-work/SKILL.md` |
| Resume paused work | Read `../resume-work/SKILL.md` |
| Update the GSD installation | Read `../update/SKILL.md` |
| Ship completed work | Read `../ship/SKILL.md` |
| Process inbox items | Read `../inbox/SKILL.md` |
| Create a clean PR branch | Read `../pr-branch/SKILL.md` |
| Undo the last GSD action | Read `../undo/SKILL.md` |
| Archive accumulated phase directories | Read `../cleanup/SKILL.md` |
| Diagnose planning directory health | Read `../health/SKILL.md` |
| Open the interactive command center | Read `../manager/SKILL.md` |
| Configure workflow toggles and model profile | Read `../settings/SKILL.md` |
| Show project statistics | Read `../stats/SKILL.md` |
| Toggle which skills are surfaced | Read `../surface/SKILL.md` |
| Show the GSD command guide | Read `../help/SKILL.md` |

Read the matched sub-skill's SKILL.md and follow its instructions. The `../<name>/SKILL.md` paths in the right column are relative to this skill's own directory.
