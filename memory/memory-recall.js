// UserPromptSubmit hook: injects the few memory facts that match the prompt. No model call, no tokens unless something matches.
const fs = require("fs");
const path = require("path");
const FILE = path.join(__dirname, "memory.jsonl");
const MAX_CHARS = 1200;
const STOP = new Set("this that with from have what when where which will would could should there their they them then than your about into just like make need want also some more only very been were does done each other".split(" "));

const words = (s) => (s.toLowerCase().match(/[a-z0-9][a-z0-9_.-]{3,}/g) || []).filter((w) => !STOP.has(w));

function recall(prompt, cwd, lines) {
  const terms = new Set([...words(prompt), ...words(path.basename(cwd || ""))]);
  if (!terms.size) return "";
  const scored = [];
  for (const line of lines) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.type !== "entity") continue;
    const name = e.name.toLowerCase();
    const obs = (e.observations || []).map((o) => [o, words(o).filter((w) => terms.has(w)).length]);
    const score = [...terms].filter((t) => name.includes(t)).length * 3 + obs.reduce((a, [, n]) => a + n, 0);
    if (score) scored.push([score, e.name, obs.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([o]) => o)]);
  }
  let out = "";
  for (const [, name, obs] of scored.sort((a, b) => b[0] - a[0]).slice(0, 5)) {
    const chunk = `- ${name}: ${obs.join(" | ")}\n`;
    if (out.length + chunk.length > MAX_CHARS) break;
    out += chunk;
  }
  return out && `Shared memory (auto-recalled, may be stale):\n${out}`;
}
module.exports = { recall };

if (require.main === module && process.argv[2] === "--selftest") {
  const assert = require("assert");
  const lines = [JSON.stringify({ type: "entity", name: "alphaapp", entityType: "project", observations: ["uses pnpm workspaces"] }),
    JSON.stringify({ type: "entity", name: "betaapp", entityType: "project", observations: ["deploys via docker"] })];
  assert(recall("fix build in alphaapp", "C:/x", lines).includes("pnpm"));
  assert(!recall("fix build in alphaapp", "C:/x", lines).includes("betaapp"));
  assert.strictEqual(recall("hi", "", lines), "");
  console.log("selftest ok");
} else if (require.main === module) {
  let raw = "";
  process.stdin.on("data", (d) => (raw += d)).on("end", () => {
    try {
      const { prompt = "", cwd = "" } = JSON.parse(raw.replace(/^\uFEFF/, ""));
      if (!fs.existsSync(FILE)) return;
      const text = recall(prompt, cwd, fs.readFileSync(FILE, "utf8").split("\n"));
      if (text) process.stdout.write(text);
    } catch { /* never block the prompt */ }
  });
}
