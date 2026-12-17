import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createIsolatedHome } from './helpers.mjs';

function run(script, mode, input, env = process.env) {
  const result = spawnSync(process.execPath, [path.resolve(import.meta.dirname, '../scripts', script), mode],
    { input, encoding: 'utf8', env });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

test('log compression retains order, counts, errors and the last run', () => {
  assert.equal(run('context.mjs', 'logs', 'ok\nok\nerror A\n' + 'pending\n'.repeat(20)),
    'ok\nok\nerror A\npending\n[previous line repeated 19 more times]');
});

test('incremental briefs retain unresolved errors until explicitly cleared', () => {
  const input = '{"goal":"fix","errors":["E1"]}\n{"goal":"fix","next":"test"}\n{"next":"test"}';
  assert.deepEqual(JSON.parse(run('context.mjs', 'brief', input)), {goal:'fix',errors:['E1'],next:'test'});
  assert.equal(run('context.mjs', 'delta', input + '\n{"errors":null}'),
    '{"goal":"fix","errors":["E1"]}\n{"next":"test"}\n{"errors":null}');
});

test('dashboard counts overlapping snapshots once and only the first input per session', () => {
  const iso = createIsolatedHome('usage-test-');
  try {
    const write = (name, data) => {
      const p = path.join(iso.homeDir, name);
      fs.mkdirSync(path.dirname(p), {recursive:true});
      fs.writeFileSync(p, data);
    };
    const entries = [1,2].map(day => ({summary:{readAt:'2026-01-0'+day, buckets:[{provider:'custom',
      totals:{uncachedInputTokens:12345,cachedInputTokens:0,cacheCreationTokens:0,outputTokens:2}}]}}));
    write('.t3/userdata/usage-summary-cache-v1.json', JSON.stringify({entries}));
    write('.codex/sessions/test.jsonl', [42,100].map(input_tokens => JSON.stringify({type:'event_msg',
      payload:{type:'token_count',info:{last_token_usage:{input_tokens}}}})).join('\n'));
    write('.claude/projects/test.jsonl',JSON.stringify({type:'assistant',message:{usage:{input_tokens:3,cache_read_input_tokens:9}}}));
    const record = (at, input, kind) => [at,1,2,input,10,1,44,8,'request',0,0,kind,[]];
    const db = name => '/providers/antigravity/' + name + '/antigravity-acp/conversations/a.db';
    write('.t3/userdata/usage-antigravity-cache-v1.json', JSON.stringify({version:1, databases:{
      [db('private-a')]:{c:[record(1,999,1),record(5,100,2),record(2,20,2)]},
      [db('private-b').replaceAll('/',String.fromCharCode(92))]:{c:[record(3,40,2)]},
      [db('invalid')]:{c:[record(1,-1,2)]},
      '/antigravity-cli/conversations/a.db':{c:[record(3,1000,2)]}
    }}));
    const out = run('usage.mjs','--first','',{...iso.env,AGENT_SYSTEM_HOME:iso.homeDir});
    assert.match(out,/custom.*12345/);
    assert.match(out,/codex .*median 42/);
    assert.match(out,/claude .*median 12/);
    assert.match(out,/antigravity first .*sessions 2 median 41/);
    assert.match(out,/profile 1 .*median 31/);
    assert.match(out,/profile 2 .*median 51/);
    assert.doesNotMatch(out,/private-/);
  } finally { iso.cleanup(); }
});
test('folded logs expand to the original ordered lines across batch boundaries', () => {
  const block = ['retry request to service', '  waiting for build output', '  timeout after 500ms'];
  const source = ['start', ...Array(100).fill(block).flat(), 'ERROR code 2',
    ...Array(25).fill(block).flat(), '[previous 3 lines repeated 4 more times]',
    String.raw`\path`, '', ...block.slice(0, 2), 'ERROR code 3'];
  const output = run('context.mjs', 'logs', source.join('\n'));
  assert.match(output, /previous 3 lines repeated/);
  assert.ok(output.length < source.join('\n').length / 4);
  const expanded = [];
  for (const line of output.split('\n')) {
    const m = line.match(/^\[previous (?:line|(\d+) lines) repeated (\d+) more times\]$/);
    if (!m) expanded.push(line.replace(/^\\/, ''));
    else {
      const prev = expanded.slice(-Number(m[1] || 1));
      for (let n = 0; n < Number(m[2]); n++) expanded.push(...prev);
    }
  }
  assert.deepEqual(expanded, source);
});

test('bounded pages reconstruct UTF-8, CRLF and literal cursor lines exactly', () => {
  const iso = createIsolatedHome('page-test-');
  try {
    const file = path.join(iso.homeDir, 'log.txt');
    const input = 'x'.repeat(467) + '🌐\r\nnext=2\n' + 'हिन्दी'.repeat(82) + '\nend';
    fs.writeFileSync(file, input);
    let offset = 0, output = '';
    while (offset < Buffer.byteLength(input)) {
      const result = spawnSync(process.execPath, [path.resolve(import.meta.dirname, '../scripts/context.mjs'), 'page', file, String(offset)]);
      assert.equal(result.status, 0, result.stderr.toString());
      assert.ok(result.stdout.length <= 500);
      const page = result.stdout.toString();
      const header = page.slice(0, page.indexOf('\n'));
      output += page.slice(page.indexOf('\n') + 1);
      if (header === 'end') break;
      const next = Number(header.split('=')[1]);
      assert.ok(next > offset);
      offset = next;
    }
    assert.equal(output, input);
  } finally { iso.cleanup(); }
});

test('profile hook applies only lossless noise-suppression rewrites', () => {
  const check = CommandLine => JSON.parse(run('rtk-antigravity-hook.js', '--status-only',
    JSON.stringify({toolCall:{args:{CommandLine}}})));
  assert.equal(check('git status').overwrite.CommandLine, 'git -c advice.statusHints=false status');
  assert.equal(check('git -C agent-system status').overwrite.CommandLine, 'git -c advice.statusHints=false -C agent-system status');
  assert.equal(check('npm ci').overwrite.CommandLine, 'npm ci --no-fund --no-audit');
  assert.equal(check('pip install requests').overwrite.CommandLine, 'pip install requests --disable-pip-version-check --progress-bar=off');
  assert.equal(check('pytest tests/').overwrite.CommandLine, 'pytest tests/ --no-header');
  for (const cmd of [
    'git push', 'git status --porcelain', 'git status | more', 'git diff', 'rtk git status',
    'npm install --json', 'npm audit', 'pip install -q requests', 'pytest -q',
  ]) {
    assert.deepEqual(check(cmd), {decision:'allow'});
  }
});
