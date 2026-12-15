# T3 Code Setup

The `configs/t3-code/` directory captures the complete T3 Code user configuration, multi-provider setup, keyboard shortcuts, usage tracking, and optional Windows background tray supervisor.

## Configuration Files (`~/.t3/userdata/`)

| Repo File | Target Location | Purpose |
| --- | --- | --- |
| `configs/t3-code/settings.json` | `~/.t3/userdata/settings.json` | Provider instances, `idleCompaction: "onReturn"`, linked environments, device support |
| `configs/t3-code/client-settings.json` | `~/.t3/userdata/client-settings.json` | UI contrast, zero panel animations, thread usage/context widgets, slash-menu skills, Brave browser search, dictation cleanup |
| `configs/t3-code/keybindings.json` | `~/.t3/userdata/keybindings.json` | Full desktop/terminal/preview/usage keybindings |

### Notable Defaults Included

- **Token & Context Hygiene:**
  - `idleCompaction: "onReturn"` (`settings.json`): Compacts idle threads cleanly when returning rather than mid-flow.
  - `persistComposerContextStrip: false` (`client-settings.json`): Avoids carrying stale context chips between prompts.
  - `toolCallVisibility: "hideSuccessful"` + `diffFilesCollapsed: true` + `diffIgnoreWhitespace: true`: Keeps the thread scannable and focused on failures and actual code changes.
- **Usage Observability:**
  - `threadDetailsUsageEnabled: true` and `threadDetailsItems.usage/context/tasks: true` keep live token/context consumption visible in every thread.
  - Press `mod+u` to open the Usage view (sub-keys `c` cost, `t` tokens, `l` limits, `mod+shift+1..4` day/week/month/quarter).
- **Multi-Provider Delegation & Skills:**
  - `providerInstances` enables `opencode`, `antigravity`, and `codex` with `usageAccess: "allowed"` (plus `claudeAgent` entry ready to toggle).
  - `showSkillsInSlashMenu: true` surfaces skills directly in the composer `/` menu.
  - `linkedEnvironmentsEnabled: true` + `enableDeviceSupport: true` + `enableAgentDeviceAccess: true`.
- **Snappy Workspace UX:**
  - `panelAnimationDurationMs: 0`, `followUpBehavior: "steer"`, `sendShortcut: "enter"`, `mod+shift+enter` to steer queued messages, `mod+enter` to send & advance when ready.

## How T3 Code Uses the Shared Rules & Skill Router

- T3 Code agents running Codex, OpenCode, Claude Code, or Antigravity read `~/.agents/AGENTS.md` (via `~/.codex/AGENTS.md`, `~/.config/opencode/AGENTS.md`, `~/.claude/CLAUDE.md`, or `dev-efficiency/rules/AGENTS.md`).
- `link-agents.ps1`, `link-agents.sh`, and `install.mjs` automatically link `~/.gemini/config/skills`, `skills.json`, and `plugins/dev-efficiency` into every isolated T3 Code Antigravity profile under `~/.t3/userdata/providers/antigravity/*/config`, and keep Codex skills enabled (removing any legacy `# BEGIN MANAGED SKILLS` disabled block).
- When running in a harness or subagent where automatic hooks do not inject skills, `rules/AGENTS.md` instructs the agent to run the canonical v5 router (supports `--agent <role>` for per-agent session deduplication):
  ```bash
  node ~/.agents/scripts/skill-router.js --query "<task>"
  ```
- Multi-provider skills like `skills/council/SKILL.md` and `skills/sol-loop/SKILL.md` natively detect T3 Code and use `orchestrator_capabilities` + `delegate_task` with parallel cross-provider delegates.

## Optional: Windows System-Tray Supervisor

On Windows, closing the T3 Code window normally exits the app and there is no native background service mode. `configs/t3-code/T3CodeTray.ps1` and `T3CodeTray.vbs` wrap `T3 Code (Beta).exe` so:

- Minimizing or clicking `X` hides T3 Code to the system tray instead of killing active sessions/background tasks.
- Left-clicking the tray icon restores the window; right-clicking gives `Open T3 Code`, `Hide to tray`, and `Quit T3 Code` (graceful shutdown).

To enable on Windows:
1. Run `node install.mjs --with-tray` (or `node install.mjs --tools=t3 --with-tray` for T3 Code only), which installs `~/bin/T3CodeTray.ps1` and `~/bin/T3CodeTray.vbs`.
2. Optionally copy `configs/t3-code/T3CodeTray.vbs` into `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\T3 Code Tray.vbs` to launch hidden at logon.
