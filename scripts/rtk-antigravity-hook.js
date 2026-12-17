// Windows-safe RTK PreToolUse wrapper for Antigravity (`run_command`).
// Rewrites allowlisted single commands via `rtk hook --ultra-compact antigravity` and passes through
// complex PowerShell pipelines, cmdlets, or POSIX commands (`ls/grep/wc/tree`) that fail in PowerShell.
const { execFileSync } = require('child_process');
const fs = require('fs');

const ALLOW = new Set([
  'git', 'gh', 'go', 'cargo', 'pytest', 'vitest', 'jest', 'docker', 'kubectl',
  'tsc', 'eslint', 'ruff', 'mypy', 'playwright', 'npm', 'pnpm', 'yarn', 'bun',
  'dotnet', 'mvn', 'gradle', 'rg', 'curl', 'pip', 'uv',
]);

function allow() {
  process.stdout.write('{"decision":"allow"}');
}

function main() {
  let raw = '';
  let input = {};
  try {
    raw = fs.readFileSync(0, 'utf8');
    input = raw ? JSON.parse(raw) : {};
  } catch {
    allow();
    return;
  }

  const cmd = String(input?.toolCall?.args?.CommandLine || '').trim();
  // Profiles use this narrow mode to preserve branch, rebase and conflict details.
  if (process.argv.includes('--status-only')) {
    if (cmd !== 'git status') return allow();
    process.stdout.write(JSON.stringify({
      decision: 'allow', overwrite: { CommandLine: 'git -c advice.statusHints=false status' },
    }));
    return;
  }
  if (!cmd || /[;|&><`\r\n]|\$\(/.test(cmd)) {
    allow();
    return;
  }

  const first = (cmd.split(/\s+/)[0] || '').replace(/^["']|["']$/g, '').toLowerCase();
  const bin = first.split(/[\\/]/).pop().replace(/\.exe$/i, '');
  if (!bin || bin === 'rtk' || !ALLOW.has(bin)) {
    allow();
    return;
  }

  try {
    const out = execFileSync('rtk', ['hook', '--ultra-compact', 'antigravity'], {
      input: raw,
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    }).trim();
    if (out) {
      const parsed = JSON.parse(out);
      if (parsed && typeof parsed.decision === 'string') {
        process.stdout.write(JSON.stringify(parsed));
        return;
      }
    }
  } catch {
    // Fail open on any RTK hook failure so commands are never blocked.
  }
  allow();
}

main();
