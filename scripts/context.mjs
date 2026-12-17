import { createInterface } from 'node:readline';

const mode = process.argv[2];
if (mode === '--help') {
  console.log('logs: fold repeated lines; preserve producer exit status separately. brief: fresh agent. delta: continuing agent. Both read scoped JSONL patches with goal, scope, decisions, evidence, errors, next. Null clears a field.');
  process.exit(0);
}
if (!['logs', 'delta', 'brief'].includes(mode)) throw Error('Expected logs, delta or brief');
const fields = new Set(['goal', 'scope', 'decisions', 'evidence', 'errors', 'next']);
const state = Object.create(null);
let previous, repeats = 0;
function flush() {
  if (repeats) {
    const marker = '[previous line repeated ' + repeats + ' more times]';
    if (marker.length < (previous.length + 1) * repeats) console.log(marker);
    else for (let i = 0; i < repeats; i++) console.log(previous);
  }
  repeats = 0;
}
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  if (mode === 'logs') {
    if (line === previous) { repeats++; continue; }
    flush();
    previous = line;
    console.log(line);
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
