import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const home = process.env.AGENT_SYSTEM_HOME || os.homedir();
const file = path.join(home, '.t3/userdata/usage-summary-cache-v1.json');
const rows = new Map();
const counters = ['uncachedInputTokens', 'cachedInputTokens', 'cacheCreationTokens', 'outputTokens'];
if (fs.existsSync(file)) {
  const { entries } = JSON.parse(fs.readFileSync(file, 'utf8'));
  // Cached date ranges overlap. Use only the freshest complete snapshot.
  const snapshot = Object.values(entries).map(e => e.summary).filter(s => Array.isArray(s?.buckets))
    .sort((a, b) => Date.parse(b.readAt) - Date.parse(a.readAt))[0];
  if (snapshot) {
    console.log(snapshot.sinceDay, 'through', snapshot.untilDay, 'as of', snapshot.readAt);
    for (const { provider, totals } of snapshot.buckets) {
      if (!counters.every(k => Number.isSafeInteger(totals[k]) && totals[k] >= 0)) throw Error('Unsupported usage counters');
      if (!rows.has(provider)) rows.set(provider, Object.fromEntries(counters.map(k => [k, 0])));
      for (const k of counters) rows.get(provider)[k] += totals[k];
    }
  }
}
if (rows.size) console.table(Object.fromEntries(rows));
else console.log('No T3 usage snapshot available');
if (process.argv.includes('--first')) {
  // Read only up to the first recorded request. Never emit messages or file names.
  function* files(dir) {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && e.name !== 'subagents') yield* files(p);
      else if (e.isFile() && e.name.endsWith('.jsonl')) yield p;
    }
  }
  async function first(p, host) {
    const stream = fs.createReadStream(p);
    try {
      for await (const line of readline.createInterface({ input: stream, crlfDelay: Infinity })) {
        let r;
        try { r = JSON.parse(line); } catch { continue; }
        if (host === 'codex' && r.type === 'event_msg' && r.payload?.type === 'token_count') {
          const n = r.payload.info?.last_token_usage?.input_tokens;
          if (Number.isSafeInteger(n)) return n;
        }
        if (host === 'claude' && r.type === 'assistant' && r.message?.usage) {
          const u = r.message.usage;
          return u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
        }
      }
    } finally { stream.destroy(); }
  }
  function report(host, values) {
    const ns = values.filter(n => Number.isSafeInteger(n) && n > 0).sort((a,b) => a-b);
    const mid = Math.floor(ns.length / 2);
    console.log(host, 'first recorded input (includes prompt), sessions', ns.length, 'median',
      ns.length ? (ns[mid] + ns[Math.floor((ns.length - 1) / 2)]) / 2 : 'unavailable');
  }
  for (const [host, dir] of [['codex', '.codex/sessions'], ['claude', '.claude/projects']]) {
    const values = [];
    for (const p of files(path.join(home, dir))) values.push(await first(p, host));
    report(host, values);
  }
  const dbPath = path.join(home, '.local/share/opencode/opencode.db');
  const values = [];
  if (fs.existsSync(dbPath)) {
    try {
      const { DatabaseSync } = await import('node:sqlite');
      const db = new DatabaseSync(dbPath, { readOnly: true });
      try {
        const query = db.prepare(`WITH usage AS (
          SELECT json_extract(data,'$.tokens') AS t,
            row_number() over (partition by session_id order by time_created,id) AS seq
          FROM message WHERE json_extract(data,'$.role')='assistant'
        ) SELECT json_extract(t,'$.input') + coalesce(json_extract(t,'$.cache.read'),0)
          + coalesce(json_extract(t,'$.cache.write'),0) AS n FROM usage WHERE seq=1`);
        for (const { n } of query.all()) values.push(n);
      } finally { db.close(); }
    } catch (error) { console.warn('OpenCode usage unavailable', error.code); }
  }
  report('opencode', values);
  const cache = path.join(home, '.t3/userdata/usage-antigravity-cache-v1.json');
  const profiles = new Map();
  if (fs.existsSync(cache)) {
    const data = JSON.parse(fs.readFileSync(cache, 'utf8'));
    if (data.version === 1) {
      for (const [key, db] of Object.entries(data.databases ?? {})) {
        const profile = key.replaceAll('\\', '/').match(/\/providers\/antigravity\/([^/]+)\/antigravity-acp\/conversations\//)?.[1];
        if (!profile || !Array.isArray(db?.c)) continue;
        // v1 also contains duplicate rollups (kind 1) stamped at conversation start.
        // Only kind 2 carries per-request timestamps. Count one request per database.
        let first;
        for (const row of db.c) {
          if (!Array.isArray(row) || row[11] !== 2 || !Number.isSafeInteger(row[0]) || row[0] <= 0) continue;
          if (!first || row[0] < first[0]) first = row;
        }
        if (!first || ![3,4,5].every(i => Number.isSafeInteger(first[i]) && first[i] >= 0)) continue;
        if (!profiles.has(profile)) profiles.set(profile, []);
        profiles.get(profile).push({ at: first[0], input: first[3] + first[4] + first[5] });
      }
    }
  }
  const samples = [...profiles.values()].flat();
  report('antigravity', samples.map(s => s.input));
  for (const [i, name] of [...profiles.keys()].sort().entries()) {
    report('antigravity profile ' + (i + 1), profiles.get(name).map(s => s.input));
  }
  if (samples.length) console.log('Latest sampled Antigravity start', new Date(Math.max(...samples.map(s => s.at))).toISOString());
}
