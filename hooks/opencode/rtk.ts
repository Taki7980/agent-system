import type { Plugin } from "@opencode-ai/plugin";

// RTK OpenCode plugin - rewrites allowlisted single commands to rtk for token savings.
// Skips multi-line/piped/chained commands and POSIX tools (ls/grep/wc/tree/cat) that fail in Windows PowerShell.
const SKIP_BINS = new Set(["ls", "grep", "wc", "tree", "cat", "find", "head", "tail", "dir", "rtk"]);

async function runProbe(cmd: Promise<unknown>): Promise<boolean> {
  try {
    const res = (await cmd) as { exitCode?: number } | undefined;
    return !(res && typeof res.exitCode === "number" && res.exitCode !== 0);
  } catch {
    return false;
  }
}

export const RtkOpenCodePlugin: Plugin = async ({ $ }) => {
  const probe = process.platform === "win32"
    ? $`where.exe rtk`.quiet()
    : $`which rtk`.quiet();
  const hasRtk = (await runProbe(probe)) || (await runProbe($`rtk --version`.quiet()));
  if (!hasRtk) {
    console.warn("[rtk] rtk binary not found in PATH - plugin disabled");
    return {};
  }

  return {
    "tool.execute.before": async (input, output) => {
      const tool = String(input?.tool ?? "").toLowerCase();
      if (tool !== "bash" && tool !== "shell") return;
      const args = output?.args;
      if (!args || typeof args !== "object") return;

      const command = (args as Record<string, unknown>).command;
      if (typeof command !== "string") return;
      const trimmed = command.trim();
      if (!trimmed || /[;|&><`\r\n]|\$\(/.test(trimmed)) return;

      const first = (trimmed.split(/\s+/)[0] || "").replace(/^["']|["']$/g, "").toLowerCase();
      const bin = first.split(/[\\/]/).pop()?.replace(/\.exe$/i, "") ?? "";
      if (!bin || SKIP_BINS.has(bin)) return;

      try {
        const result = await $`rtk rewrite ${trimmed}`.quiet().nothrow();
        const rewritten = String(result.stdout).trim();
        if (rewritten && rewritten !== trimmed) {
          (args as Record<string, unknown>).command = rewritten;
        }
      } catch {
        // rtk rewrite failed - pass through unchanged
      }
    },
  };
};
