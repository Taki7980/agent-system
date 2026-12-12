// SessionStart: inject a compact copy of the i-have-adhd rules so it is always on (skill itself sets disable-model-invocation).
// Compact copy (no examples) saves ~1.2k tokens per session; full text stays in ~/.agents/skills/i-have-adhd/SKILL.md for other agents.
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, 'adhd-rules.md');
try {
  const body = fs.readFileSync(file, 'utf8');
  process.stdout.write('I-HAVE-ADHD MODE ACTIVE\n\n' + body);
} catch (e) {
  process.stderr.write('adhd-activate: ' + e.message + '\n');
}
