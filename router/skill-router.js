// UserPromptSubmit: point Claude at the few skills a prompt needs, so the skill listing can stay hidden.
// Every SKILL.md in ~/.agents/skills is indexed from its frontmatter (name + description) and
// scored with BM25; hand-written RULES below add precision for wording descriptions miss.
// No match prints nothing (0 tokens). Each skill is hinted once per session.
// Any agent (Codex, T3 Code, scripts) can ask too: node skill-router.js --query "<task>"
// Test: node skill-router.js --test
const fs = require('fs');
const os = require('os');
const path = require('path');

const SKILLS = path.join(os.homedir(), '.agents', 'skills');
const MAX = 3;
// BM25 floor and distinct-term floor, tuned on the --test prompts; lower = more hints, more noise.
const MIN_SCORE = 7;
const MIN_TERMS = 2;

// Broad words such as "output" and "context" do not establish a specialized task.
// These gates apply only to fuzzy matches; explicit skill requests and rules still win.
const AUTO_INTENT = {
  'full-output-enforcement': /\b(complete|full|entire|unabridged) (code|implementation|files?)\b|\b(no|without) (placeholders?|truncation)\b/i,
  'analyze-data-quality': /\b(data(set)?s?|csv|parquet|queries|dashboards?|analytics|metrics)\b/i,
  'validate-data': /\b(data(set)?s?|analysis|analytics|calculations?|methodology|metrics|statistics)\b/i,
  'create-data-context': /\b(semantic layer|data context|analytics|datasets?|metrics|warehouse)\b/i,
  'caveman-optimize': /\bcaveman\b/i,
  'sol-loop': /\bsol[- ]loop\b/i,
  'gpt-taste': /\b(frontend|front-end|ui|ux|website|landing page|gsap|visual design)\b/i,
  'gather-business-context': /\b(business|product|stakeholders?|revenue|customers?|analytics|organisation|organization)\b/i,
  'repomix': /\b(pack|bundle|compress|export|combine)\b.*\b(repo|repository|codebase|source)\b|\b(repo|repository|codebase|source)\b.*\b(pack|bundle|compress|export|combine)\b/i,
};

// Not routable from Claude: Codex-only (same list as link-agents.ps1) or mode switches that hooks already run.
const SKIP = /^(artifact-template-|figma-)|^(control-in-app-browser|imagegen|openai-docs|plugin-creator|plugin-management|skill-installer|template-creator|yeet|gmail|slack|documents|presentations|spreadsheets|pdf|caveman|ponytail|i-have-adhd|find-skills|index)$|-help$|-gain$|-stats$/;

// Order matters: first matches win the MAX slots.
const RULES = [
  [/\bstripe\b/i, ['stripe-best-practices', 'stripe-docs']],
  [/\b(pentest\w*|penetration test\w*|owasp|vulnerabilit\w+|security (scan|test|audit)\w*)\b/i, ['find-security-vulnerabilities-in-code', 'owasp-top-10-testing']],
  [/\bmerge conflicts?\b|\brebase conflicts?\b/i, ['resolving-merge-conflicts']],
  [/\b(ci|github actions?|workflow run|pipeline) (is |are )?(fail\w*|broken|red)\b|\bfix (the )?ci\b/i, ['gh-fix-ci']],
  [/\b(pr|review) (comments?|threads?|feedback)\b/i, ['gh-address-comments']],
  [/\b(open|file|create|raise|make) (a |the |my )?(pr|pull request)\b/i, ['file-pr']],
  [/\bcouncil\b/i, ['council']],
  // pstack skills (cursor/plugins): their descriptions miss everyday wording
  [/\bwhy (was|were|is|are|did|does|do) (this|that|it|we|they|the)\b.*\b(built|designed|written|chosen|picked|added|done|way|like this)\b|\bdesign rationale\b|\bpostmortem\b/i, ['why']],
  [/\bblast radius\b|\bwhat (could|would|might|will) (this|it|the change)\b.*\bbreak\b|\bbreak (anything|something) else\b/i, ['blast-radius']],
  [/\b(sketch|design) (the )?(types|signatures|interfaces?|module structure)\b|\bbefore (writing|any) code\b/i, ['architect']],
  [/\b(sharpen|deepen|improve|rewrite) (my |this |the )?prompt\b/i, ['sharpen']],
  [/\b(ai tells|sounds? (like )?ai|de-?slop|unslop)\b/i, ['unslop', 'humanizer']],
  [/\bsol[- ]loop\b/i, ['sol-loop']],
  [/\bcommit message\b|\bwrite (a |the )?commit\b/i, ['caveman-commit']],
  [/\b(compress|shrink|trim|slim)\w*\b.*\b(claude\.md|agents\.md|memory file|prompt file|todo list|instructions?)|\b(claude\.md|agents\.md|memory file)\b.*\b(compress|shrink|trim|slim|too long)/i, ['caveman-compress']],
  [/\b(react native|expo)\b.*\banimat\w+|\banimat\w+.*\b(react native|expo)\b/i, ['animate-expo']],
  [/\b(animat\w+|motion design|transitions?|gsap|framer motion|micro-?interactions?)\b/i, ['animate', 'review-animations']],
  [/\b(front-?end|ui|ux|landing page|redesign\w*|web ?page|web ?site|hero section|tailwind|css|styling|responsive|design system|look and feel)\b/i, ['impeccable', 'emil-design-eng']],
  [/\b(diagram|flowchart|sequence chart|swimlane|org chart|er model)\b/i, ['diagram-design']],
  [/\b(debug\w*|diagnos\w+|flaky|intermittent\w*|root cause|regression|crash\w*|memory leak|find out why)\b/i, ['diagnosing-bugs']],
  [/\b(tdd|test-first|test first|red-green)\b/i, ['tdd']],
  [/\b(refactor\w*|restructur\w+)\b/i, ['safe-refactor']],
  [/\b(schema|database|db|data|api) migration\b|\bmigrate (the )?(schema|database|db)\b/i, ['migration']],
  [/\breview (my |the |this )?(code|pr|diff|changes|branch|commit)\b|\bcode review\b/i, ['review-agent']],
  [/\b(kpis?|scorecard|wbr|mbr|qbr)\b/i, ['design-kpis', 'kpi-reporting']],
  [/\b(csv|parquet|data quality|dataset)\b/i, ['duckdb', 'analyze-data-quality']],
  [/\b(charts?|graphs?|plots?|data vi[sz]\w*|visuali[sz]e data)\b/i, ['visualize-data']],
  [/\b(swift|swiftui|ios app)\b/i, ['write-swift']],
  [/\b(humani[sz]e|ai-sounding|sounds? like ai)\b/i, ['humanizer']],
  [/\b(write|edit|create|improve) (a |the |my |this )?(skill|agents\.md|claude\.md)\b/i, ['writing-for-agents']],
  [/\bgrill me\b|\bstress-test (my|this|the) (plan|idea|design)\b/i, ['grilling']],
  [/\bobsidian\b/i, ['obsidian-vault']],
  [/\bnotebook ?l+m\b|\bnlm\b|\byoutube (videos?|channel)\b/i, ['notebooklm']],
  [/\bjupyter|\bipynb\b|\bnotebooks?\b(?! ?l+m\b)/i, ['jupyter-notebooks']],
];

// Words every description uses ("Use when the user asks..."), so they carry no signal.
const STOP = new Set(('a an the and or of to in on for with by from as at is are be been this that these those it its ' +
  'use used uses using when whenever user users ask asks asked say says said want wants need needs any all into via ' +
  'not no only also than then your you my me i we our us skill skills claude agent agents codex task tasks work ' +
  'help do does doing make makes get gets run like eg etc trigger triggers triggered before after over about out ' +
  'up so if can could will would should just new one two more most some such other each how what why which who ' +
  'there here them they their have has had was were please let lets ok okay thing things way ' +
  // generic coding verbs/nouns: in almost every prompt, so they only create false matches
  'add adds write writes build builds create update fix change implement show set give turn current well don know ' +
  've already feature features project new file files function code app step steps improve find api').split(' '));

function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  for (const suf of ['ing', 'ed']) {
    if (w.length > suf.length + 3 && w.endsWith(suf)) {
      const s = w.slice(0, -suf.length);
      return /([b-df-hj-np-tv-z])\1$/.test(s) ? s.slice(0, -1) : s; // debugging -> debug
    }
  }
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

function tokens(text) {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9+#]*/g) || [])
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}

// Reads `name:`/`description:` from YAML frontmatter, including folded (`>`, `|`) blocks.
function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([\w-]+):\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2];
    if (/^[>|][-+]?$/.test(v)) {
      const buf = [];
      while (i + 1 < lines.length && /^(\s+\S|\s*$)/.test(lines[i + 1])) buf.push(lines[++i].trim());
      v = buf.join(' ');
    }
    out[kv[1]] = v.replace(/^['"]|['"]$/g, '').trim();
  }
  return out;
}

function head(file) {
  // Frontmatter sits at the top; 4 KB covers every description without reading whole skill bodies.
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(4096);
    return buf.toString('utf8', 0, fs.readSync(fd, buf, 0, 4096, 0));
  } finally { fs.closeSync(fd); }
}

// shortcut: re-reads ~180 frontmatters per prompt (~30 ms); cache to disk if the library grows past ~1000.
function buildIndex(dir = SKILLS) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  const docs = [];
  for (const n of names) {
    const file = path.join(dir, n, 'SKILL.md');
    if (!fs.existsSync(file)) continue;
    let fm = {};
    try { fm = frontmatter(head(file)); } catch (e) { process.stderr.write(`skill-router: ${n}: ${e.message}\n`); continue; }
    const nameToks = tokens(n.replace(/-/g, ' '));
    // Name words count 3x: a skill's name is its most deliberate keyword.
    docs.push({ name: n, nameSet: new Set(nameToks), terms: [...nameToks, ...nameToks, ...nameToks, ...tokens(fm.description || '')] });
  }
  return docs;
}

function bm25(prompt, docs) {
  const q = [...new Set(tokens(prompt))];
  if (!q.length || !docs.length) return [];
  const N = docs.length;
  const avg = docs.reduce((s, d) => s + d.terms.length, 0) / N;
  const df = new Map();
  const nameDf = new Map();
  for (const d of docs) {
    for (const t of new Set(d.terms)) df.set(t, (df.get(t) || 0) + 1);
    for (const t of d.nameSet) nameDf.set(t, (nameDf.get(t) || 0) + 1);
  }
  const k1 = 1.2, b = 0.75;
  const scored = [];
  for (const d of docs) {
    let score = 0, hits = 0, nameHit = false;
    for (const t of q) {
      const tf = d.terms.filter((x) => x === t).length;
      if (!tf) continue;
      const n = df.get(t);
      // A name word shared by <=2 skill names is distinctive ("dashboard"); common ones ("test", "design") are not.
      const distinct = t.length > 2 && d.nameSet.has(t) && nameDf.get(t) <= 2;
      score += (distinct ? 2 : 1) * Math.log(1 + (N - n + 0.5) / (n + 0.5)) * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * d.terms.length / avg));
      hits++;
      if (distinct) nameHit = true;
    }
    // One word may suffice when it is part of the skill's name ("dashboard" -> build-dashboard).
    if (score >= MIN_SCORE && (hits >= MIN_TERMS || nameHit)) scored.push({ name: d.name, score });
  }
  return scored.sort((x, y) => y.score - x.score);
}

function route(prompt, docs) {
  if (/^\s*\//.test(prompt)) return []; // slash command: the harness loads that skill itself
  const usable = docs.filter((d) => !SKIP.test(d.name));
  const have = new Set(usable.map((d) => d.name));
  const picked = [];
  const add = (n) => { if (have.has(n) && !picked.includes(n)) picked.push(n); };
  const text = prompt.toLowerCase();
  // Explicit mention wins: hyphenated names verbatim, single words only as "<name> skill" / "skill <name>".
  for (const n of have) {
    if (n.includes('-') ? text.includes(n) : new RegExp(`\\b${n} skill\\b|\\bskill ${n}\\b`).test(text)) add(n);
  }
  for (const [re, skills] of RULES) if (re.test(prompt)) skills.forEach(add);
  for (const hit of bm25(prompt, usable)) {
    if (!AUTO_INTENT[hit.name] || AUTO_INTENT[hit.name].test(prompt)) add(hit.name);
  }
  return picked.slice(0, MAX);
}

function seenFile(sessionId) {
  return path.join(os.tmpdir(), 'claude-skill-router', `${String(sessionId).replace(/[^\w-]/g, '_')}.json`);
}

function hint(picked) {
  const dir = SKILLS.replace(/\\/g, '/');
  return `Skill router: this task matches ${picked.join(', ')}. Before starting, Read ${dir}/<name>/SKILL.md for each one the task really needs. Skip for trivial changes.`;
}

function main() {
  let input = {};
  try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { return; }
  const prompt = typeof input.prompt === 'string' ? input.prompt : '';
  if (!prompt) return;
  let picked = route(prompt, buildIndex());
  if (input.session_id) {
    const file = seenFile(input.session_id);
    let seen = [];
    try { seen = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first hint this session */ }
    picked = picked.filter((n) => !seen.includes(n));
    if (picked.length) {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(seen.concat(picked)));
      } catch (e) { process.stderr.write(`skill-router: ${e.message}\n`); }
    }
  }
  if (picked.length) process.stdout.write(hint(picked));
}

function test() {
  const assert = require('assert');
  const docs = buildIndex();
  assert.ok(docs.length > 50, 'skills library not found');
  const names = new Set(docs.map((d) => d.name));
  for (const [, skills] of RULES) for (const s of skills) assert.ok(names.has(s), `rule names missing skill: ${s}`);
  for (const d of docs) assert.ok(d.terms.length > 3, `no description parsed: ${d.name}`);
  assert.deepStrictEqual(frontmatter('---\nname: x\ndescription: >\n  folded one\n  two\nother: y\n---\n'), { name: 'x', description: 'folded one two', other: 'y' });
  assert.strictEqual(stem('debugging'), 'debug');

  const r = (p) => route(p, docs);
  const has = (p, s) => assert.ok(r(p).includes(s), `${JSON.stringify(p)} -> ${r(p)} (want ${s})`);
  const none = (p) => assert.deepStrictEqual(r(p), [], `${JSON.stringify(p)} should route nothing`);
  // Trivial or chatty prompts cost nothing.
  for (const p of ['fix typo in README', 'rename this variable', 'what does qa mean', 'the build is quick', 'thanks, looks good', 'yes do it', 'continue']) none(p);
  none('/caveman build the frontend');
  // Hand rules.
  assert.deepStrictEqual(r('build the frontend for the settings page').slice(0, 2), ['impeccable', 'emil-design-eng']);
  has('debug why login is flaky', 'diagnosing-bugs');
  has('use the tdd skill here', 'tdd');
  has('apply safe-refactor to utils', 'safe-refactor');
  has('use Notebook LLM to digest these youtube videos', 'notebooklm');
  has('fix this jupyter notebook cell', 'jupyter-notebooks');
  has('compress my CLAUDE.md to save tokens', 'caveman-compress');
  has('my CLAUDE.md is too long, shrink it', 'caveman-compress');
  assert.deepStrictEqual(r('the api returns 500 sometimes, find out why'), ['diagnosing-bugs']);
  has('council this change', 'council');
  has('open a PR for this branch', 'file-pr');
  // Token/display requests and concise answers must not trigger unrelated workflows.
  for (const prompt of [
    'Optimize Codex terminal token context usage visibility and T3 Code performance',
    'Use GPT 6.1 Sol Low for daily disk cleanup',
    'Give precise accurate output without descriptive filler',
  ]) {
    assert.ok(!r(prompt).some((name) => Object.hasOwn(AUTO_INTENT, name)), `${prompt} -> ${r(prompt)}`);
  }
  has('return complete code without placeholders', 'full-output-enforcement');
  has('assess data quality in this CSV dataset', 'analyze-data-quality');
  has('validate the methodology and calculations in this analysis', 'validate-data');
  has('create a semantic layer for analytics metrics', 'create-data-context');
  has('use sol-loop to review this change', 'sol-loop');
  has('apply gpt-taste to this website', 'gpt-taste');
  has('use caveman-optimize for this observation', 'caveman-optimize');
  // BM25 alone: no hand rule mentions these words.
  has('scan this repo for leaked secrets and vulnerable dependencies with strix', 'ci-security-scanning-with-strix');
  has('make a pitch deck brand kit with logo and colors', 'brandkit');
  has('estimate the TAM SAM SOM market size for our product', 'market-sizing');
  has('pack this codebase into one file for an llm', 'repomix');
  has('add a dashboard showing weekly revenue', 'build-dashboard');
  has('write a spec for the login feature', 'to-spec');
  // Everyday coding prompts must stay silent.
  for (const p of ['update the readme with install steps', 'write a function to parse dates', 'fix the failing test in auth',
    'add logging to the api handler', 'explain this error message', 'install dependencies and run the build',
    'why is this slow', 'move this helper into utils']) {
    none(p);
  }
  assert.strictEqual(r('stripe frontend with animation and refactor and debug').length, MAX);
  assert.ok(!r('generate an image of a cat').includes('imagegen'), 'codex-only skill routed');
  console.log(`skill-router: ok (${docs.length} skills indexed)`);
}

if (process.argv.includes('--test')) test();
else if (process.argv.includes('--query')) {
  const p = process.argv.slice(process.argv.indexOf('--query') + 1).join(' ');
  const docs = buildIndex();
  const picked = route(p, docs);
  const scores = new Map(bm25(p, docs.filter((d) => !SKIP.test(d.name))).map((h) => [h.name, h.score.toFixed(1)]));
  for (const n of picked) console.log(`${n}\t${scores.get(n) || 'rule'}\t${SKILLS.replace(/\\/g, '/')}/${n}/SKILL.md`);
}
else main();
