import type { Plugin } from "@opencode-ai/plugin";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import os from "node:os";

const HOME = os.homedir().replace(/\\/g, "/");
const ROUTER_PATH = `${HOME}/.agents/scripts/skill-router.js`;

export const SkillRouterPlugin: Plugin = async ({ directory }) => {
  return {
    "chat.message": async (input, output) => {
      if (!input?.sessionID || !Array.isArray(output?.parts)) return;
      const prompt = output.parts
        .filter((p): p is Extract<typeof output.parts[number], { type: "text" }> => p?.type === "text")
        .filter((p) => !p.synthetic && !p.ignored && typeof p.text === "string")
        .map((p) => p.text)
        .join("\n")
        .trim();
      if (!prompt) return;

      try {
        const args = [
          ROUTER_PATH,
          "--json",
          "--host",
          "opencode",
          "--session",
          input.sessionID,
          ...(directory ? ["--cwd", directory] : []),
          "--query",
          prompt,
        ];
        const raw = execFileSync("node", args, {
          timeout: 3000,
          encoding: "utf8",
          windowsHide: true,
        }).trim();
        if (!raw) return;
        const parsed = JSON.parse(raw) as { hint?: string };
        if (parsed?.hint) {
          output.parts.push({
            id: randomUUID(),
            sessionID: input.sessionID,
            messageID: input.messageID || output.message?.id || "msg",
            type: "text",
            text: `\n[${parsed.hint}]`,
            synthetic: true,
          });
        }
      } catch {
        // Fail open so router issues never block user prompts.
      }
    },
    "tool.definition": async (input, output) => {
      if (input?.toolID === "skill") {
        output.description =
          `Load a specialized skill on demand. Skills are auto-routed per prompt; read the suggested ${HOME}/.agents/skills/<name>/SKILL.md directly.`;
      }
    },
  };
};

export default SkillRouterPlugin;
