// Where do Claude Code tokens go? Read-only scan of ~/.claude/projects transcripts; prints aggregates only.
// Usage: node ~/.agents/scripts/token-audit.js [days=7]
// shortcut: Claude transcripts only (Codex/opencode not scanned); T3's Usage view (mod+u) covers those.
const fs = require('fs'), path = require('path');
const home = process.env.USERPROFILE || process.env.HOME;
const root = path.join(home, '.claude', 'projects');
const days = +process.argv[2] || 7, since = Date.now() - days * 864e5;

let rates = {};
try { const r = require(path.join(home, '.t3', 'userdata', 'usage-model-rates.json')); rates = r.document || r; } catch { /* cost column omitted */ }

const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.jsonl') && fs.statSync(p).mtimeMs > since) files.push(p);
  }
})(root);

const tool = {}, model = {}, sess = [], rewrites = [];
const len = c => (typeof c === 'string' ? c.length : JSON.stringify(c || '').length);
for (const f of files) {
  const names = {}, seen = new Set();
  const s = { name: path.basename(path.dirname(f)).slice(-34), sub: f.includes('subagents'), turns: 0, first: 0, peak: 0, cr: 0, cw: 0, model: '' };
  let prev = 0, prevT = 0, prevModel = '', compacted = false;
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!line) continue;
    let j; try { j = JSON.parse(line); } catch { continue; }
    const m = j.message;
    if (j.isCompactSummary || j.subtype === 'compact_boundary') compacted = true;
    if (j.type === 'assistant' && m?.usage) {
      for (const b of m.content || []) if (b.type === 'tool_use') names[b.id] = b.name;
      if (seen.has(m.id) || m.model === '<synthetic>') continue;
      seen.add(m.id);
      const u = m.usage, cr = u.cache_read_input_tokens || 0, cw = u.cache_creation_input_tokens || 0;
      const ctx = (u.input_tokens || 0) + cr + cw, t = Date.parse(j.timestamp);
      s.turns++; s.model = m.model; s.first ||= ctx; s.peak = Math.max(s.peak, ctx); s.cr += cr; s.cw += cw;
      const a = (model[m.model] ??= { turns: 0, out: 0, cr: 0, cw: 0, cw1h: 0 });
      // 1-hour writes cost more than 5-minute ones; older transcripts without the split count as 5-minute
      a.turns++; a.out += u.output_tokens || 0; a.cr += cr; a.cw += cw; a.cw1h += u.cache_creation?.ephemeral_1h_input_tokens || 0;
      // an already-built context read back mostly uncached = cache expired or was invalidated
      if (prev > 20000 && cr < prev * 0.2) {
        const idle = Math.round((t - prevT) / 6e4);
        const cause = compacted ? 'compaction' : prevModel !== m.model ? 'model switch' : idle >= 55 ? `idle ${idle} min` : 'config/plugin/MCP change or upgrade';
        rewrites.push({ name: s.name, model: m.model, cw, cause });
      }
      prev = ctx; prevT = t; prevModel = m.model; compacted = false;
    }
    if (j.type === 'user' && Array.isArray(m?.content)) for (const b of m.content) if (b.type === 'tool_result') {
      let n = names[b.tool_use_id] || '?';
      if (n.startsWith('mcp__')) n = n.split('__').slice(0, 3).join('__');
      const a = (tool[n] ??= { n: 0, c: 0, max: 0 }), l = len(b.content);
      a.n++; a.c += l; a.max = Math.max(a.max, l);
    }
  }
  if (s.turns) sess.push(s);
}

const k = n => (n / 1e3).toFixed(0) + 'k';
const usd = (m, v) => {
  const p = rates[m]; if (!p) return null;
  const w5 = p.cache_creation_input_token_cost, w1h = p.cache_creation_input_token_cost_above_1hr || w5;
  return v.cr * p.cache_read_input_token_cost + (v.cw - v.cw1h) * w5 + v.cw1h * w1h + v.out * p.output_cost_per_token;
};
console.log(`last ${days} days: ${sess.length} sessions`);
console.log('\nMODEL                 turns  output  cacheRead  cacheWrite(1h)       est.$ (API rates)  $/turn');
for (const [m, v] of Object.entries(model).sort((a, b) => b[1].cr - a[1].cr)) {
  const c = usd(m, v);
  console.log(m.padEnd(22), String(v.turns).padEnd(6), k(v.out).padEnd(7), k(v.cr).padEnd(10), `${k(v.cw)} (${k(v.cw1h)})`.padEnd(20), c == null ? '' : c.toFixed(2).padEnd(18) + (c / v.turns).toFixed(3));
}
console.log('\nCACHE REWRITES (context paid for twice)');
for (const r of rewrites) console.log(r.name.padEnd(36), r.model.padEnd(20), k(r.cw).padEnd(6), r.cause);
if (!rewrites.length) console.log('none');
const main = sess.filter(s => !s.sub), med = a => a.sort((x, y) => x - y)[a.length >> 1] || 0;
console.log(`\nmain threads ${main.length}: median first-turn context ${k(med(main.map(s => s.first)))}, median peak ${k(med(main.map(s => s.peak)))}`);
console.log('\nTOP THREADS by tokens processed');
for (const s of main.sort((a, b) => b.cr + b.cw - (a.cr + a.cw)).slice(0, 6))
  console.log(s.name.padEnd(36), s.model.padEnd(20), 'turns', String(s.turns).padEnd(4), 'peak', k(s.peak).padEnd(6), 'processed', k(s.cr + s.cw));
console.log('\nTOOL RESULTS (chars; divide by 4 for tokens)');
for (const [n, v] of Object.entries(tool).sort((a, b) => b[1].c - a[1].c).slice(0, 10))
  console.log(n.padEnd(38), 'calls', String(v.n).padEnd(5), 'total', k(v.c).padEnd(7), 'avg', k(v.c / v.n).padEnd(5), 'max', k(v.max));
