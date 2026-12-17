// Where do Claude Code tokens go, and how is the cross-provider environment tuned?
// Usage:
//   node ~/.agents/scripts/token-audit.js [days=7]   (Claude transcript token audit)
//   node ~/.agents/scripts/token-audit.js --env      (Cross-provider static overhead & sync health)
const fs = require('fs'), path = require('path'), os = require('os');
const home = process.env.USERPROFILE || process.env.HOME || os.homedir();

function fileSha12(p) {
  try {
    return require('crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 12);
  } catch { return null; }
}

function envAudit() {
  const canonicalRules = path.join(home, '.agents', 'AGENTS.md');
  const rulesBytes = fs.existsSync(canonicalRules) ? fs.statSync(canonicalRules).size : 0;
  const rulesHash = fileSha12(canonicalRules);
  console.log(`AGENTS.md: ${rulesBytes}B (~${Math.round(rulesBytes / 4)} tok) sha=${rulesHash || 'missing'}`);

  const targets = [
    ['Claude CLAUDE.md', path.join(home, '.claude', 'CLAUDE.md'), 'import'],
    ['Codex AGENTS.md', path.join(home, '.codex', 'AGENTS.md'), 'hardlink'],
    ['OpenCode AGENTS.md', path.join(home, '.config', 'opencode', 'AGENTS.md'), 'hardlink'],
    ['Antigravity AGENTS.md', path.join(home, '.gemini', 'config', 'plugins', 'dev-efficiency', 'rules', 'AGENTS.md'), 'hardlink'],
  ];
  for (const [label, p, mode] of targets) {
    if (!fs.existsSync(p)) { console.log(`  ${label}: MISSING (${p})`); continue; }
    if (mode === 'import') {
      const txt = fs.readFileSync(p, 'utf8');
      const ok = /^@~\/\.agents\/AGENTS\.md/m.test(txt);
      console.log(`  ${label}: ${fs.statSync(p).size}B, imports AGENTS.md=${ok}`);
    } else {
      const same = fileSha12(p) === rulesHash;
      console.log(`  ${label}: ${same ? 'SYNCED' : 'DRIFTED'} (${fs.statSync(p).size}B)`);
    }
  }

  // Skills frontmatter baseline vs per-provider exposure
  const skillsDir = path.join(home, '.agents', 'skills');
  const skills = fs.readdirSync(skillsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(skillsDir, d.name, 'SKILL.md')))
    .map((d) => d.name)
    .sort();
  let fmBytes = 0;
  for (const n of skills) {
    const txt = fs.readFileSync(path.join(skillsDir, n, 'SKILL.md'), 'utf8');
    const m = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (m) fmBytes += Buffer.byteLength(m[1], 'utf8');
  }
  console.log(`\nSkills library: ${skills.length} skills (raw frontmatter if unhidden: ${fmBytes}B ~${Math.round(fmBytes / 4)} tok)`);

  // Claude
  try {
    const cs = JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8'));
    const ov = cs.skillOverrides || {};
    const notUserOnly = skills.filter((n) => ov[n] !== 'user-invocable-only');
    const plugins = Object.entries(cs.enabledPlugins || {}).filter(([, v]) => v).map(([k]) => k);
    let mcps = [];
    try {
      const cj = JSON.parse(fs.readFileSync(path.join(home, '.claude.json'), 'utf8'));
      mcps = Object.keys(cj.mcpServers || {});
    } catch { /* ignore */ }
    console.log(`Claude: skillListingMaxDescChars=${cs.skillListingMaxDescChars}, unhiddenLibSkills=${notUserOnly.length}, plugins=[${plugins.join(', ')}], mcps=[${mcps.join(', ')}]`);
  } catch (e) { console.log('Claude: error reading settings:', e.message); }

  // Codex
  try {
    const toml = fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8');
    const disabledMatches = toml.match(/enabled\s*=\s*false/g) || [];
    const budget = toml.match(/^\[skills\]\s*\r?\n([^[]*)/m)?.[1].match(/^max_context_tokens\s*=\s*(\d+)/m)?.[1];
    console.log(`Codex skill catalog budget: ${budget || 'provider default'} tokens (excludes loaded instructions)`);
    const skillPaths = [...toml.matchAll(/path\s*=\s*'([^']+)'/g)].map((m) => m[1]);
    const libDisabled = skills.filter((n) => skillPaths.some((p) => p.endsWith(`\\${n}\\SKILL.md`) || p.endsWith(`/${n}/SKILL.md`)));
    const mcps = [...toml.matchAll(/^\[mcp_servers\.([^\]]+)\]/gm)].map((m) => m[1]);
    const pluginsOn = [...toml.matchAll(/^\[plugins\."([^"]+)"\]\r?\nenabled\s*=\s*true/gm)].map((m) => m[1]);
    console.log(`Codex: libSkillsDisabled=${libDisabled.length}/${skills.length} (total disabled entries=${disabledMatches.length}), pluginsOn=[${pluginsOn.join(', ')}], mcps=[${mcps.join(', ')}]`);
  } catch (e) { console.log('Codex: error reading config.toml:', e.message); }

  // Antigravity
  try {
    const gc = JSON.parse(fs.readFileSync(path.join(home, '.gemini', 'config', 'config.json'), 'utf8'));
    const plugins = Object.entries(gc.plugins || {}).map(([k, v]) => `${k}:${v?.enabled !== false ? 'on' : 'off'}`);
    const hasHooks = fs.existsSync(path.join(home, '.gemini', 'config', 'plugins', 'dev-efficiency', 'hooks.json'));
    console.log(`Antigravity: plugins=[${plugins.join(', ')}], dev-efficiency hooks=${hasHooks}`);
  } catch (e) { console.log('Antigravity: error reading config:', e.message); }

  // OpenCode
  try {
    const ocDir = path.join(home, '.config', 'opencode', 'plugins');
    const ocPlugins = fs.existsSync(ocDir) ? fs.readdirSync(ocDir).sort() : [];
    const rawOc = fs.readFileSync(path.join(home, '.config', 'opencode', 'opencode.jsonc'), 'utf8')
      .replace(/("(?:\\.|[^"\\])*")|\/\/.*$|\/\*[\s\S]*?\*\//gm, (m, str) => str || '');
    const oc = JSON.parse(rawOc);
    const mcps = Object.entries(oc.mcp || {}).filter(([, v]) => v?.enabled !== false).map(([k]) => k);
    console.log(`OpenCode: plugins=[${ocPlugins.join(', ')}], mcps=[${mcps.join(', ')}]`);
  } catch (e) { console.log('OpenCode: error reading config:', e.message); }
}

if (process.argv.includes('--env')) {
  envAudit();
  process.exit(0);
}

const root = path.join(home, '.claude', 'projects');
const days = +process.argv[2] || 7, since = Date.now() - days * 864e5;

let rates = {};
try { const r = require(path.join(home, '.t3', 'userdata', 'usage-model-rates.json')); rates = r.document || r; } catch { /* cost column omitted */ }

const files = [];
(function walk(d) {
  if (!fs.existsSync(d)) return;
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
      a.turns++; a.out += u.output_tokens || 0; a.cr += cr; a.cw += cw; a.cw1h += u.cache_creation?.ephemeral_1h_input_tokens || 0;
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
