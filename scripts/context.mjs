import fs from 'node:fs';
import { createInterface } from 'node:readline';

const mode = process.argv[2];
if (mode === '--help') {
  console.log('page FILE [byte-offset]: read up to 500 UTF-8 bytes including the continuation header.');
  console.log('logs: fold repeated lines and blocks; preserve producer exit status separately. brief: fresh agent. delta: continuing agent. Both read scoped JSONL patches with goal, scope, decisions, evidence, errors, next. Null clears a field.');
  process.exit(0);
}
if (mode === 'page') {
  const offset = Number(process.argv[4] ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0) throw Error('Invalid byte offset');
  const file = process.argv[3];
  if (!file || !fs.statSync(file).isFile()) throw Error('Expected a regular UTF-8 file');
  const fd = fs.openSync(file, 'r');
  try {
    // Reserve 32 bytes for the cursor and one lookahead byte for UTF-8 boundaries.
    const bytes = Buffer.alloc(469);
    const n = fs.readSync(fd, bytes, 0, bytes.length, offset);
    let end = n;
    if (n === bytes.length) {
      end--;
      while (end && (bytes[end] & 0xc0) === 0x80) end--;
    }
    if (n && !end) throw Error('Invalid UTF-8 boundary');
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, end));
    fs.writeFileSync(1, (end < n ? 'next=' + (offset + end) : 'end') + '\n' + text);
  } finally { fs.closeSync(fd); }
  process.exit(0);
}

if (!['logs', 'delta', 'brief'].includes(mode)) throw Error('Expected logs, delta or brief');
const fields = new Set(['goal', 'scope', 'decisions', 'evidence', 'errors', 'next']);
const state = Object.create(null);
// Bound lookahead even for unending build logs. References count original lines.
const lines = [];
let chars = 0;
function literal(line) {
  // Escape marker-shaped input so a diagnostic cannot be mistaken for a count.
  console.log(/^(?:\\|\[previous (?:line|\d+ lines) repeated \d+ more times\]$)/.test(line) ? '\\' + line : line);
}
function flush() {
  for (let i = 0; i < lines.length;) {
    let width = 1, copies = 1, marker = '';
    for (let n = 1; n <= 32 && i + 2 * n <= lines.length; n++) {
      if (lines[i] !== lines[i + n]) continue;
      let end = i + n;
      while (end < lines.length && lines[end] === lines[end - n]) end++;
      const count = Math.floor((end - i) / n);
      if (count < 2) continue;
      const label = n === 1 ? 'line' : n + ' lines';
      const tag = '[previous ' + label + ' repeated ' + (count - 1) + ' more times]';
      const size = lines.slice(i, i + n).reduce((sum, line) => sum + line.length + 1, 0);
      if (size * (count - 1) <= tag.length + 1) continue;
      width = n;
      copies = count;
      marker = tag;
      break;
    }
    for (let k = 0; k < width; k++) literal(lines[i + k]);
    if (marker) console.log(marker);
    i += width * copies;
  }
  lines.length = 0;
  chars = 0;
}
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  if (mode === 'logs') {
    lines.push(line);
    chars += line.length;
    if (lines.length >= 256 || chars >= 262144) flush();
    continue;
  }
  if (!line.trim()) continue;
  let patch;
  try { patch = JSON.parse(line); } catch { throw Error('Expected a JSON object per line'); }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('Expected a state patch');
  const changes = {};
  for (const [key, value] of Object.entries(patch)) {
    if (!fields.has(key) || !(typeof value === 'string' || value === null ||
      (Array.isArray(value) && value.every(v => typeof v === 'string')))) throw Error('Invalid brief field or value');
    if (JSON.stringify(state[key]) === JSON.stringify(value)) continue;
    changes[key] = value;
    state[key] = value;
  }
  if (mode === 'delta' && Object.keys(changes).length) console.log(JSON.stringify(changes));
}
flush();
if (mode === 'brief') console.log(JSON.stringify(state));
