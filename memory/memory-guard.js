// Blocks secret-like text from entering shared memory.
// Hook mode (stdin = Claude PreToolUse JSON): exit 2 blocks the memory write.
// Scan mode (`--scan`): checks memory.jsonl for secrets other agents may have written.
const fs = require("fs");
const path = require("path");
const FILE = path.join(__dirname, "memory.jsonl");
const PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS key"],
  [/\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}/, "GitHub token"],
  [/\bsk-[A-Za-z0-9_-]{20,}/, "API key (sk-)"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, "Slack token"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, "Google API key"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, "JWT"],
  [/\bNRAK-[A-Z0-9]{20,}/, "New Relic key"],
  [/[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:[^\s@/]+@/i, "credentials in URL"],
  [/\b(password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key)\b\s*[:=]\s*["']?[^\s"',]{6,}/i, "key=value secret"],
];
const hit = (text) => PATTERNS.find(([re]) => re.test(text));
module.exports = { hit };
if (require.main !== module) return;

if (process.argv[2] === "--scan") {
  if (!fs.existsSync(FILE)) process.exit(0);
  const bad = fs.readFileSync(FILE, "utf8").split("\n")
    .map((line, i) => [i + 1, hit(line)]).filter(([, h]) => h);
  for (const [n, [, name]] of bad) console.log(`memory-guard: possible ${name} in ${FILE}:${n}. Remove it with delete_observations.`);
  process.exit(0);
}

if (process.argv[2] === "--selftest") {
  const assert = require("assert");
  assert(hit("token: ghp_" + "a".repeat(36)));
  assert(hit("db postgres://admin:hunter22@db.local/x"));
  assert(hit("password = s3cretValue"));
  assert(!hit("repo uses pnpm and deploys via GitHub Actions"));
  console.log("selftest ok");
  process.exit(0);
}

let raw = "";
process.stdin.on("data", (d) => (raw += d)).on("end", () => {
  let input;
  try { input = JSON.parse(raw.replace(/^\uFEFF/, "")).tool_input; } catch { process.exit(0); }
  const h = hit(JSON.stringify(input ?? ""));
  if (h) {
    process.stderr.write(`memory-guard: blocked, looks like a ${h[1]}. Never save secrets to shared memory; save the fact without the value.`);
    process.exit(2);
  }
});
