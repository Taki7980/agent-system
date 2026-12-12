// Canonical router lives in ~/.agents/scripts/skill-router.js. Kept as shim so Codex trusted_hash & legacy paths stay valid.
require(require('path').join(require('os').homedir(), '.agents', 'scripts', 'skill-router.js'));
