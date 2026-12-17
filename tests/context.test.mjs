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
    const out = run('usage.mjs','--first','',{...iso.env,AGENT_SYSTEM_HOME:iso.homeDir});
    assert.match(out,/custom.*12345/);
    assert.match(out,/codex .*median 42/);
    assert.match(out,/claude .*median 12/);
  } finally { iso.cleanup(); }
});
