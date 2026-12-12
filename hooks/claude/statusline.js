// Claude Code status line. Width-aware: wraps segments onto up to 2 lines using $COLUMNS, drops lowest-priority ones if still too wide.
// Schema: https://code.claude.com/docs/en/statusline
let raw = '';
process.stdin.on('data', d => (raw += d));
process.stdin.on('end', () => {
  let j = {};
  try { j = JSON.parse(raw); } catch {}
  const width = Math.max(20, (parseInt(process.env.COLUMNS, 10) || 80) - 4); // margin for Claude Code's padding
  const c = (n, s) => `\x1b[${n}m${s}\x1b[0m`;
  const vis = s => [...s.replace(/\x1b\[[0-9;]*m/g, '')].length;
  const color = p => (p >= 85 ? 31 : p >= 60 ? 33 : 32);
  const bar = (p, n) => { const f = Math.round((Math.min(100, Math.max(0, p)) / 100) * n); return '█'.repeat(f) + '░'.repeat(n - f); };
  const k = n => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n));
  const ttl = epoch => {
    if (!epoch) return '';
    const s = Math.max(0, Math.floor(epoch - Date.now() / 1000));
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return d ? ` ${d}d${h}h` : h ? ` ${h}h${String(m).padStart(2, '0')}m` : ` ${m}m`;
  };

  // Segments in priority order: [full text, compact text]
  const segs = [];
  const model = j.model?.display_name ?? 'Claude';
  const effort = j.effort?.level;
  segs.push([c('36;1', model) + (effort ? c(2, ` ${effort}`) : ''), c('36;1', model)]);

  const cw = j.context_window ?? {};
  if (cw.used_percentage != null) {
    const u = cw.used_percentage;
    const cu = cw.current_usage;
    const used = cu ? (cu.input_tokens ?? 0) + (cu.cache_creation_input_tokens ?? 0) + (cu.cache_read_input_tokens ?? 0) : null;
    const tok = used != null && cw.context_window_size ? ` ${k(used)}/${k(cw.context_window_size)}` : '';
    segs.push([
      c(color(u), `ctx ${bar(u, 8)} ${Math.round(u)}%${tok}`),
      c(color(u), `ctx ${Math.round(u)}%`),
    ]);
  }

  const rl = j.rate_limits ?? {};
  for (const [key, label] of [['five_hour', '5h'], ['seven_day', '7d']]) {
    const r = rl[key];
    if (r?.used_percentage == null) continue;
    const left = Math.round(100 - r.used_percentage);
    segs.push([
      c(color(r.used_percentage), `${label} ${left}% left`) + c(2, ttl(r.resets_at) ? ` (${ttl(r.resets_at).trim()})` : ''),
      c(color(r.used_percentage), `${label} ${left}%`),
    ]);
  }

  const pc = j.prompt_cache;
  if (pc?.hit_ratio != null) segs.push([c(2, `cache ${Math.round(pc.hit_ratio * 100)}%${pc.warm === false ? ' cold' : ''}`), null]);
  if (j.cost?.total_cost_usd != null) segs.push([c(2, `$${j.cost.total_cost_usd.toFixed(2)}`), null]);

  // Pack: try full text on up to 2 lines; if anything is left over, retry with compact text; then drop from the end.
  const sep = c(2, ' │ ');
  const pack = items => {
    const lines = [[]];
    for (const s of items) {
      const cur = lines[lines.length - 1];
      const len = vis(cur.concat(s).join(sep));
      if (cur.length && len > width) { if (lines.length === 2) return null; lines.push([s]); }
      else cur.push(s);
    }
    return lines.some(l => vis(l.join(sep)) > width) ? null : lines;
  };
  let items = segs.map(s => s[0]);
  let lines = pack(items) ?? pack((items = segs.map(s => s[1] ?? s[0])));
  while (!lines && items.length > 1) lines = pack((items = items.slice(0, -1)));
  lines ??= [[items[0]]];

  process.stdout.write(lines.map(l => l.join(sep)).join('\n'));
});
