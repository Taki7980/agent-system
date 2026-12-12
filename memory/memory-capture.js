// SessionEnd / PreCompact hook: hands the new part of the transcript to a detached worker.
// Worker: free model distills lasting facts -> secret guard -> memory server (file-locked writes).
// Costs no Claude tokens. Log: capture.log next to this file.
const fs = require("fs");
const path = require("path");
const { spawn, execFileSync } = require("child_process");
const DIR = __dirname;
const STATE = path.join(DIR, "capture-state.json");
const LOG = path.join(DIR, "capture.log");
const MODELS = ["opencode/deepseek-v4.1-flash-free", "opencode/glm-5.3-flash-free"];
function resolveOpencode() {
  if (process.env.OPENCODE_BIN) return process.env.OPENCODE_BIN;
  if (process.platform === "win32" && process.env.APPDATA) {
    const candidate = path.join(process.env.APPDATA, "npm", "node_modules", "opencode-ai", "bin", "opencode.exe");
    if (fs.existsSync(candidate)) return candidate;
  }
  return "opencode";
}
const OPENCODE = resolveOpencode();
const MAX_CHARS = 24000; // shortcut: keeps only the tail of very long sessions; upgrade to chunking if facts get missed
const log = (m) => fs.appendFileSync(LOG, `${new Date().toISOString()} ${m}\n`);

// Plain user/assistant text only; tool calls, tool output and meta lines are dropped.
function conversationText(lines) {
  const out = [];
  for (const line of lines) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if ((e.type !== "user" && e.type !== "assistant") || e.isMeta || !e.message) continue;
    const c = e.message.content;
    const text = typeof c === "string" ? c : (Array.isArray(c) ? c.filter((p) => p.type === "text").map((p) => p.text).join("\n") : "");
    if (text.trim() && !text.startsWith("<")) out.push(`${e.type.toUpperCase()}: ${text.trim()}`);
  }
  return out.join("\n\n");
}

function parseFacts(output) {
  const m = output.match(/\[[\s\S]*\]/);
  if (!m) return [];
  try {
    return JSON.parse(m[0]).filter((f) => f && typeof f.entity === "string" && typeof f.fact === "string")
      .map((f) => ({ entity: f.entity.trim().toLowerCase().slice(0, 60), type: String(f.type || "fact"), fact: f.fact.trim().slice(0, 300) }))
      .filter((f) => f.entity && f.fact);
  } catch { return []; }
}
module.exports = { conversationText, parseFacts };

// Minimal MCP stdio client against the same pinned server every agent uses.
function writeFacts(facts) {
  return new Promise((resolve, reject) => {
    const srv = spawn("cmd.exe", ["/d", "/c", "npx", "-y", "@modelcontextprotocol/server-memory@2.0.1"], {
      env: { ...process.env, MEMORY_FILE_PATH: path.join(DIR, "memory.jsonl").replace(/\\/g, "/") }, windowsHide: true });
    let buf = "";
    const pending = new Map();
    srv.stdout.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        try { const msg = JSON.parse(line); pending.get(msg.id)?.(msg); } catch {}
      }
    });
    let id = 0;
    const call = (method, params) => new Promise((res) => { const n = ++id; pending.set(n, res); srv.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n"); });
    const timer = setTimeout(() => { srv.kill(); reject(new Error("memory server timeout")); }, 120000);
    (async () => {
      await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "memory-capture", version: "1" } });
      srv.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
      const byEntity = new Map();
      for (const f of facts) { if (!byEntity.has(f.entity)) byEntity.set(f.entity, { type: f.type, obs: [] }); byEntity.get(f.entity).obs.push(f.fact); }
      // create_entities skips names that exist; add_observations skips duplicate facts.
      await call("tools/call", { name: "create_entities", arguments: { entities: [...byEntity].map(([name, v]) => ({ name, entityType: v.type, observations: [] })) } });
      const r = await call("tools/call", { name: "add_observations", arguments: { observations: [...byEntity].map(([entityName, v]) => ({ entityName, contents: v.obs })) } });
      clearTimeout(timer); srv.stdin.end(); srv.kill();
      r.error || r.result?.isError ? reject(new Error(JSON.stringify(r.error || r.result))) : resolve();
    })().catch((e) => { clearTimeout(timer); srv.kill(); reject(e); });
  });
}

async function worker(transcript, cwd) {
  const { hit } = require("./memory-guard.js");
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : {};
  const lines = fs.readFileSync(transcript, "utf8").split("\n");
  const from = state[transcript] || 0;
  let text = conversationText(lines.slice(from));
  if (text.length < 1500) return log(`skip ${path.basename(transcript)}: too little new text`);
  text = text.slice(-MAX_CHARS);
  const work = path.join(DIR, "work");
  fs.mkdirSync(work, { recursive: true });
  const file = path.join(work, `t-${process.pid}.txt`);
  const prompt = "Do not call any tools. Read the conversation below and extract up to 10 LASTING facts worth remembering for future work: " +
    "project setup, conventions, commands, architecture, decisions and why, user preferences, recurring problems and their fixes. " +
    "Skip task progress, one-off details, anything already obvious, and never include secrets, tokens, passwords, keys, customer data. " +
    'Reply with ONLY a JSON array: [{"entity":"<project or tool or topic name, short, lowercase>","type":"project|tool|preference|decision|convention|issue","fact":"<one self-contained sentence>"}]. Reply [] if nothing lasting.';
  fs.writeFileSync(file, `${prompt}\n\nProject folder: ${cwd}\n\n--- CONVERSATION ---\n${text}`);
  let out = "";
  try {
    for (const model of MODELS) {
      try {
        out = execFileSync(OPENCODE, ["run", "-m", model, "-f", file, "Follow the instructions at the top of the attached file."], { cwd: work, encoding: "utf8", timeout: 300000, windowsHide: true, maxBuffer: 1 << 24 });
      } catch (e) { out = String(e.stdout || ""); }
      if (/\[[\s\S]*\]/.test(out)) break;
      log(`${model} gave no JSON: ${out.replace(/\x1b\[[0-9;]*m/g, "").trim().slice(-160)}`);
    }
  } finally { fs.rmSync(file, { force: true }); }
  // No answer from any model: keep the state so the next session end retries this text.
  if (!/\[[\s\S]*\]/.test(out)) throw new Error("no model produced facts");
  const facts = parseFacts(out).filter((f) => !hit(`${f.entity} ${f.fact}`));
  if (facts.length) await writeFacts(facts);
  state[transcript] = lines.length;
  fs.writeFileSync(STATE, JSON.stringify(state));
  log(`saved ${facts.length} facts from ${path.basename(transcript)}`);
}

if (require.main !== module) return;
const [mode, a, b] = process.argv.slice(2);
if (mode === "--selftest") {
  const assert = require("assert");
  const t = [JSON.stringify({ type: "user", message: { content: "use pnpm here" } }),
    JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: "x" }] } }),
    JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "ok" }, { type: "tool_use" }] } })];
  assert.strictEqual(conversationText(t), "USER: use pnpm here\n\nASSISTANT: ok");
  assert.deepStrictEqual(parseFacts('noise [{"entity":"Alphaapp","type":"project","fact":"uses pnpm"}] end'), [{ entity: "alphaapp", type: "project", fact: "uses pnpm" }]);
  assert.deepStrictEqual(parseFacts("no json"), []);
  console.log("selftest ok");
} else if (mode === "--worker") {
  worker(a, b).catch((e) => log(`error ${path.basename(a)}: ${e.message.slice(0, 300)}`));
} else {
  let raw = "";
  process.stdin.on("data", (d) => (raw += d)).on("end", () => {
    try {
      const { transcript_path, cwd = "" } = JSON.parse(raw.replace(/^\uFEFF/, ""));
      if (transcript_path && fs.existsSync(transcript_path))
        spawn(process.execPath, [__filename, "--worker", transcript_path, cwd], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    } catch { /* never block the session */ }
  });
}
