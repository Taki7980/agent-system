import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  INSTALL_SCRIPT,
  REPO_ROOT,
  VERIFY_SCRIPT,
  assertValidJsonNoPlaceholders,
  createIsolatedHome,
  listSkillDirs,
  runNode,
  sha256File,
} from './helpers.mjs';

test('dry-run leaves isolated temp home with spaces untouched', () => {
  const iso = createIsolatedHome('agent-sys-dryrun-');
  try {
    const emptyRes = runNode(INSTALL_SCRIPT, ['--dry-run'], { env: iso.env });
    assert.equal(emptyRes.status, 0, `dry-run failed: ${emptyRes.stderr || emptyRes.stdout}`);
    assert.match(emptyRes.stdout, /DRY RUN/);
    assert.match(emptyRes.stdout, /Dry run complete \(no files written\)\./);
    assert.deepEqual(fs.readdirSync(iso.homeDir), []);

    // Also verify dry-run does not modify or back up pre-existing user files
    const prefsPath = path.join(iso.homeDir, '.agents', 'preferences.md');
    const claudeSettingsPath = path.join(iso.homeDir, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(prefsPath), { recursive: true });
    fs.mkdirSync(path.dirname(claudeSettingsPath), { recursive: true });
    const origPrefs = '# Existing User Prefs\nkeep = true\n';
    const origClaude = JSON.stringify({ model: 'sonnet', env: { USER_KEEP: '1' } }, null, 2) + '\n';
    fs.writeFileSync(prefsPath, origPrefs);
    fs.writeFileSync(claudeSettingsPath, origClaude);

    const populatedRes = runNode(INSTALL_SCRIPT, ['--dry-run'], { env: iso.env });
    assert.equal(populatedRes.status, 0, `populated dry-run failed: ${populatedRes.stderr || populatedRes.stdout}`);
    assert.equal(fs.readFileSync(prefsPath, 'utf8'), origPrefs);
    assert.equal(fs.readFileSync(claudeSettingsPath, 'utf8'), origClaude);
    assert.equal(fs.existsSync(path.join(iso.homeDir, '.agents', 'backups')), false);
    assert.equal(fs.existsSync(path.join(iso.homeDir, '.agents', 'AGENTS.md')), false);
  } finally {
    iso.cleanup();
  }
});

test('fresh default install + verify succeeds in isolated temp home with spaces', () => {
  const iso = createIsolatedHome('agent-sys-fresh-');
  try {
    const base = path.join(iso.homeDir, '.gemini/config');
    const library = path.join(iso.homeDir, '.agents/skills');
    const profiles = path.join(iso.homeDir, '.t3/userdata/providers/antigravity');
    const profile = path.join(profiles, 'test/config');
    const custom = path.join(profiles, 'custom/config/skills');
    for (const dir of [base, library, profile, custom]) fs.mkdirSync(dir, {recursive:true});
    const system = path.join(iso.homeDir, '.codex/skills/.system');
    for (const name of ['unique-route-test', 'ast-grep', 'only-manual']) {
      const dir = path.join(system, name);
      fs.mkdirSync(dir, {recursive:true});
      const manual = name === 'only-manual' ? 'disable-model-invocation: true\n' : '';
      fs.writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: ' + name + '\n' + manual + 'description: Routing fixture\n---\n');
    }
    const pdf = path.join(system, 'pdf/SKILL.md');
    const original = '---\nname: pdf\ndescription: Long original description\n---\nKeep this exact text.';
    fs.mkdirSync(path.dirname(pdf), {recursive:true});
    fs.writeFileSync(pdf, original);
    const synced = path.join(iso.homeDir, '.claude/skills/synced/group/unique-bench');
    fs.mkdirSync(synced, {recursive:true});
    fs.writeFileSync(path.join(synced, 'SKILL.md'), '---\nname: unique-bench\ndescription: Routing fixture\n---\n');
    fs.writeFileSync(path.join(profile, 'hooks.json'), JSON.stringify({custom:{enabled:true}}));
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    fs.symlinkSync(library, path.join(base, 'skills'), linkType);
    fs.symlinkSync(path.join(base, 'skills'), path.join(profile, 'skills'), linkType);
    fs.writeFileSync(path.join(custom, 'keep.txt'), 'keep');
    fs.writeFileSync(path.join(profile, 'skills.json'), JSON.stringify({entries:[{path:'custom'}]}));
    const installRes = runNode(INSTALL_SCRIPT, [], { env: iso.env });
    assert.equal(
      installRes.status,
      0,
      `install.mjs failed:\nSTDOUT:\n${installRes.stdout}\nSTDERR:\n${installRes.stderr}`
    );
    assert.match(installRes.stdout, /Verification PASSED\./);

    for (const dir of [base, profile]) {
      assert.equal(fs.lstatSync(path.join(dir, 'skills'), { throwIfNoEntry:false }), undefined);
      assert.ok(fs.existsSync(path.join(dir, 'plugins/dev-efficiency/hooks.json')));
    }
    assert.equal(fs.readFileSync(path.join(custom, 'keep.txt'), 'utf8'), 'keep');
    assert.equal(assertValidJsonNoPlaceholders(path.join(profile, 'skills.json')).entries[0].path, 'custom');
    const hooks = assertValidJsonNoPlaceholders(path.join(profile, 'hooks.json'));
    assert.equal(hooks.custom.enabled, true);
    assert.ok(hooks['agent-status'].PreToolUse[0].hooks[0].command.endsWith('--status-only'));
    assert.ok(hooks['skill-router'].PreInvocation[0].command.includes('--antigravity'));
    const registered = dir => assertValidJsonNoPlaceholders(path.join(dir,'skills.json')).entries.some(e => e.path.includes('unique-bench'));
    assert.ok(registered(base));
    assert.ok(!registered(profile));
    const native = () => assertValidJsonNoPlaceholders(path.join(profile, 'skills.json')).entries.map(e => e.path);
    const root = system.replaceAll('\\', '/');
    assert.ok(!native().includes(root));
    assert.ok(!native().includes(root + '/unique-route-test/SKILL.md'));
    assert.ok(native().includes(root + '/only-manual/SKILL.md'));
    assert.ok(native().includes(root + '/ast-grep/SKILL.md'));
    const pointer = native().find(f => f.endsWith('/skill-index/codex/pdf/SKILL.md'));
    assert.ok(pointer);
    assert.ok(fs.readFileSync(pointer, 'utf8').includes(pdf.replaceAll('\\', '/')));
    assert.equal(fs.readFileSync(pdf, 'utf8'), original);
    const sync = path.join(iso.homeDir, '.agents/scripts/antigravity-skills.mjs');
    assert.equal(runNode(sync, [], {env:iso.env}).status, 0);
    fs.symlinkSync(library, path.join(base, 'skills'), linkType);
    const cfg = path.join(profile, 'config.json');
    fs.writeFileSync(cfg, JSON.stringify({plugins:{'dev-efficiency':{enabled:false}}}));
    assert.notEqual(runNode(sync, [], {env:iso.env}).status, 0);
    assert.ok(registered(profile));
    assert.ok(!native().includes(pointer));
    assert.ok(fs.existsSync(pdf));
    assert.ok(native().includes(root));
    assert.ok(!native().includes(root + '/only-manual/SKILL.md'));
    assert.ok(fs.lstatSync(path.join(base, 'skills')).isSymbolicLink());
    fs.writeFileSync(cfg, '{}');
    assert.equal(runNode(sync, [], {env:iso.env}).status, 0);
    const verifyRes = runNode(VERIFY_SCRIPT, [], { env: iso.env });
    assert.equal(
      verifyRes.status,
      0,
      `verify.mjs failed:\nSTDOUT:\n${verifyRes.stdout}\nSTDERR:\n${verifyRes.stderr}`
    );
    assert.match(verifyRes.stdout, /Verification PASSED\./);

    // Rules & SHA-256 sync
    const canonicalAgents = path.join(iso.homeDir, '.agents', 'AGENTS.md');
    const prefsPath = path.join(iso.homeDir, '.agents', 'preferences.md');
    const claudeMd = path.join(iso.homeDir, '.claude', 'CLAUDE.md');
    assert.ok(fs.existsSync(canonicalAgents));
    assert.ok(fs.existsSync(prefsPath));
    assert.ok(fs.existsSync(claudeMd));

    const expectedHash = sha256File(canonicalAgents);
    for (const target of [
      path.join(iso.homeDir, '.codex', 'AGENTS.md'),
      path.join(iso.homeDir, '.config', 'opencode', 'AGENTS.md'),
      path.join(iso.homeDir, '.gemini', 'config', 'plugins', 'dev-efficiency', 'rules', 'AGENTS.md'),
    ]) {
      assert.ok(fs.existsSync(target), `Missing synced AGENTS.md: ${target}`);
      assert.equal(sha256File(target), expectedHash, `AGENTS.md hash mismatch at ${target}`);
    }

    // Library + Claude skill links
    const repoSkills = listSkillDirs(path.join(REPO_ROOT, 'skills'));
    const installedSkills = listSkillDirs(path.join(iso.homeDir, '.agents', 'skills'));
    assert.ok(installedSkills.length >= repoSkills.length);
    for (const s of repoSkills) {
      assert.ok(installedSkills.includes(s), `Missing installed skill: ${s}`);
    }

    assert.ok(fs.existsSync(path.join(iso.homeDir, '.agents', 'skills', 'INDEX.md')));
    assert.ok(installedSkills.includes('ast-grep'));
    assert.ok(installedSkills.includes('debug'));

    const claudeSkills = listSkillDirs(path.join(iso.homeDir, '.claude', 'skills'));
    assert.deepEqual(claudeSkills, repoSkills);

    // Router, shim, memory, profiles, shared-context
    assert.ok(fs.existsSync(path.join(iso.homeDir, '.agents', 'scripts', 'skill-router.js')));
    assert.ok(fs.existsSync(path.join(iso.homeDir, '.claude', 'hooks', 'skill-router.js')));
    for (const memScript of ['memory-capture.js', 'memory-guard.js', 'memory-recall.js']) {
      assert.ok(fs.existsSync(path.join(iso.homeDir, '.agents', 'memory', memScript)));
    }
    assert.ok(fs.existsSync(path.join(iso.homeDir, '.agents', 'profiles', 'root-router.md')));
    assert.ok(fs.existsSync(path.join(iso.homeDir, '.agents', 'shared-context')));

    // JSON & text configs valid, no unresolved placeholders, spaced home paths expanded
    const claudeSettings = assertValidJsonNoPlaceholders(path.join(iso.homeDir, '.claude', 'settings.json'));
    assert.ok(
      claudeSettings.hooks?.UserPromptSubmit?.some((g) =>
        (g.hooks || []).some((h) => String(h.command || '').includes(iso.homeFwd))
      ),
      'Expected Claude UserPromptSubmit hook command to include spaced temp home path'
    );
    assert.equal(claudeSettings.env.ENABLE_TOOL_SEARCH, 'auto:1');
    assertValidJsonNoPlaceholders(path.join(iso.homeDir, '.codex', 'hooks.json'));
    assertValidJsonNoPlaceholders(path.join(iso.homeDir, '.t3', 'userdata', 'settings.json'));
    assertValidJsonNoPlaceholders(path.join(iso.homeDir, '.t3', 'userdata', 'client-settings.json'));
    assertValidJsonNoPlaceholders(path.join(iso.homeDir, '.t3', 'userdata', 'keybindings.json'));
    assertValidJsonNoPlaceholders(path.join(iso.homeDir, '.gemini', 'config', 'config.json'));
    assertValidJsonNoPlaceholders(path.join(iso.homeDir, '.gemini', 'config', 'skills.json'));
    assertValidJsonNoPlaceholders(path.join(iso.homeDir, '.gemini', 'config', 'plugins', 'dev-efficiency', 'plugin.json'));
    assertValidJsonNoPlaceholders(path.join(iso.homeDir, '.gemini', 'config', 'plugins', 'dev-efficiency', 'hooks.json'));
    assertValidJsonNoPlaceholders(path.join(iso.homeDir, '.config', 'opencode', 'package.json'));

    for (const textFile of [
      path.join(iso.homeDir, '.codex', 'config.toml'),
      path.join(iso.homeDir, '.codex', 'snippet.config.toml'),
      path.join(iso.homeDir, '.agents', 'scripts', 'source-slice.py'),
      path.join(iso.homeDir, '.config', 'opencode', 'opencode.jsonc'),
      path.join(iso.homeDir, '.rtk', 'filters.toml'),
    ]) {
      assert.ok(fs.existsSync(textFile), `Missing config file: ${textFile}`);
      const raw = fs.readFileSync(textFile, 'utf8');
      assert.doesNotMatch(raw, /\{\{[A-Z0-9_]+\}\}/, `Unresolved template placeholder in ${textFile}`);
    }
    const toml = fs.readFileSync(path.join(iso.homeDir, '.codex', 'config.toml'), 'utf8');
    if (toml.includes('mcp_servers.shared-context')) {
      assert.ok(toml.includes(iso.homeFwd), 'Expected shared-context to use the isolated home');
    }
  } finally {
    iso.cleanup();
  }
});

test('repeat install preserves user config across tools without --force-configs', () => {
  const iso = createIsolatedHome('agent-sys-repeat-');
  try {
    const first = runNode(INSTALL_SCRIPT, [], { env: iso.env });
    assert.equal(first.status, 0, `first install failed: ${first.stderr || first.stdout}`);

    const library = path.join(iso.homeDir, '.agents', 'skills');
    for (const alias of ['yeet', 'gh-fix-ci']) {
      fs.mkdirSync(path.join(library, alias));
      fs.copyFileSync(path.join(library, 'github', 'sources', alias, 'original.md'), path.join(library, alias, 'SKILL.md'));
    }
    fs.writeFileSync(path.join(library, 'gh-fix-ci', 'local.txt'), 'custom');
    const pluginDir = path.join(iso.homeDir, '.claude', 'plugins');
    const installPath = path.join(pluginDir, 'cache', 'humanizer');
    fs.mkdirSync(installPath, { recursive: true });
    fs.writeFileSync(path.join(installPath, 'SKILL.md'), '---\nname: humanizer\n---\n');
    fs.writeFileSync(path.join(pluginDir, 'installed_plugins.json'), JSON.stringify({
      plugins: { 'humanizer@humanizer': [{ installPath }] },
    }));

    // 1. Customize ~/.agents/preferences.md
    const prefsPath = path.join(iso.homeDir, '.agents', 'preferences.md');
    const customPrefs = '# User Custom Preferences\npreferred_name = Test Engineer\nkeep_custom = true\n';
    fs.writeFileSync(prefsPath, customPrefs);

    // 2. Customize ~/.claude/settings.json & ~/.claude.json
    const claudeSettingsPath = path.join(iso.homeDir, '.claude', 'settings.json');
    const claudeSettings = JSON.parse(fs.readFileSync(claudeSettingsPath, 'utf8'));
    claudeSettings.enabledPlugins['humanizer@humanizer'] = true;
    claudeSettings.env = { ...(claudeSettings.env || {}), USER_CUSTOM_ENV: 'preserve-me' };
    claudeSettings.permissions = claudeSettings.permissions || {};
    claudeSettings.permissions.allow = [...(claudeSettings.permissions.allow || []), 'Bash(echo user-custom *)'];
    claudeSettings.skillOverrides = { ...(claudeSettings.skillOverrides || {}), 'user-custom-skill': 'allow' };
    claudeSettings.hooks = claudeSettings.hooks || {};
    claudeSettings.hooks.PreToolUse = [
      ...(claudeSettings.hooks.PreToolUse || []),
      { matcher: '^Read$', hooks: [{ type: 'command', command: 'echo user-custom-hook' }] },
    ];
    fs.writeFileSync(claudeSettingsPath, JSON.stringify(claudeSettings, null, 2) + '\n');

    const claudeJsonPath = path.join(iso.homeDir, '.claude.json');
    const existingClaudeJson = fs.existsSync(claudeJsonPath)
      ? JSON.parse(fs.readFileSync(claudeJsonPath, 'utf8'))
      : {};
    existingClaudeJson.oauthAccount = { emailAddress: 'custom-user@example.com' };
    existingClaudeJson.projects = { '/tmp/user-project': { trust: true } };
    existingClaudeJson.mcpServers = {
      ...(existingClaudeJson.mcpServers || {}),
      'user-custom-mcp': { type: 'stdio', command: 'user-mcp', args: ['--serve'] },
    };
    fs.writeFileSync(claudeJsonPath, JSON.stringify(existingClaudeJson, null, 2) + '\n');

    // 3. Customize ~/.codex/config.toml & ~/.codex/hooks.json
    const codexTomlPath = path.join(iso.homeDir, '.codex', 'config.toml');
    assert.match(fs.readFileSync(codexTomlPath, 'utf8'), /\[skills\]\s+max_context_tokens = 128/);
    const customToml =
      'user_custom_flag = true\n\n' +
      fs.readFileSync(codexTomlPath, 'utf8') +
      '\n[profiles.user_custom]\nmodel = "o3"\n\n[mcp_servers.user_custom]\ncommand = "custom-bin"\n';
    fs.writeFileSync(codexTomlPath, customToml);

    const codexHooksPath = path.join(iso.homeDir, '.codex', 'hooks.json');
    const codexHooks = JSON.parse(fs.readFileSync(codexHooksPath, 'utf8'));
    codexHooks.hooks.Stop = [{ hooks: [{ type: 'command', command: 'echo user-codex-stop' }] }];
    fs.writeFileSync(codexHooksPath, JSON.stringify(codexHooks, null, 2) + '\n');

    // 4. Customize OpenCode configs
    const ocConfPath = path.join(iso.homeDir, '.config', 'opencode', 'opencode.jsonc');
    const customOcConf = '// User custom opencode config\n{\n  "share": "disabled",\n  "userCustomOption": true\n}\n';
    fs.writeFileSync(ocConfPath, customOcConf);

    const ocPkgPath = path.join(iso.homeDir, '.config', 'opencode', 'package.json');
    const customOcPkg = JSON.stringify({ name: 'user-custom-opencode', dependencies: { custom: '1.0.0' } }, null, 2) + '\n';
    fs.writeFileSync(ocPkgPath, customOcPkg);

    // 5. Customize T3 Code settings & client-settings
    const t3SettingsPath = path.join(iso.homeDir, '.t3', 'userdata', 'settings.json');
    const t3Settings = JSON.parse(fs.readFileSync(t3SettingsPath, 'utf8'));
    t3Settings.userCustomT3Flag = 'keep-t3-setting';
    fs.writeFileSync(t3SettingsPath, JSON.stringify(t3Settings, null, 2) + '\n');

    const t3ClientPath = path.join(iso.homeDir, '.t3', 'userdata', 'client-settings.json');
    const t3Client = JSON.parse(fs.readFileSync(t3ClientPath, 'utf8'));
    t3Client.voiceMicrophones = ['Studio Condenser Mic'];
    t3Client.voiceMicrophone = 'Studio Condenser Mic';
    t3Client.favorites = ['C:/projects/favorite-repo'];
    t3Client.userClientCustom = 42;
    fs.writeFileSync(t3ClientPath, JSON.stringify(t3Client, null, 2) + '\n');

    // 6. Customize Gemini config.json & RTK filters.toml
    const geminiCfgPath = path.join(iso.homeDir, '.gemini', 'config', 'config.json');
    const geminiCfg = JSON.parse(fs.readFileSync(geminiCfgPath, 'utf8'));
    geminiCfg.userCustomGemini = 'preserved';
    fs.writeFileSync(geminiCfgPath, JSON.stringify(geminiCfg, null, 2) + '\n');

    const rtkFiltersPath = path.join(iso.homeDir, '.rtk', 'filters.toml');
    const customRtk = fs.readFileSync(rtkFiltersPath, 'utf8') + '\n# user custom rtk filter\n';
    fs.writeFileSync(rtkFiltersPath, customRtk);

    const watcher = path.join(iso.homeDir, '.agents', 'skills', 'babysit-pr', 'scripts', 'pr-wait');
    if (process.platform !== 'win32') fs.chmodSync(watcher, 0o644);

    // Run repeat install without --force-configs
    const second = runNode(INSTALL_SCRIPT, [], { env: iso.env });
    assert.equal(second.status, 0, `repeat install failed: ${second.stderr || second.stdout}`);
    assert.match(second.stdout, /Verification PASSED\./);
    if (process.platform !== 'win32') fs.accessSync(watcher, fs.constants.X_OK);

    assert.ok(fs.existsSync(path.join(iso.homeDir, '.claude', 'skills', 'humanizer', 'SKILL.md')));
    assert.equal(fs.existsSync(path.join(library, 'yeet')), false);
    assert.equal(fs.readFileSync(path.join(library, 'gh-fix-ci', 'local.txt'), 'utf8'), 'custom');
    // Verify all user customizations were preserved
    assert.equal(fs.readFileSync(prefsPath, 'utf8'), customPrefs);

    const claudeAfter = assertValidJsonNoPlaceholders(claudeSettingsPath);
    assert.equal(claudeAfter.env?.USER_CUSTOM_ENV, 'preserve-me');
    assert.ok(claudeAfter.permissions?.allow?.includes('Bash(echo user-custom *)'));
    assert.equal(claudeAfter.skillOverrides?.['user-custom-skill'], 'allow');
    assert.ok(
      claudeAfter.hooks?.PreToolUse?.some((g) =>
        (g.hooks || []).some((h) => h.command === 'echo user-custom-hook')
      )
    );

    const claudeJsonAfter = assertValidJsonNoPlaceholders(claudeJsonPath);
    assert.deepEqual(claudeJsonAfter.oauthAccount, { emailAddress: 'custom-user@example.com' });
    assert.deepEqual(claudeJsonAfter.projects, { '/tmp/user-project': { trust: true } });
    assert.deepEqual(claudeJsonAfter.mcpServers?.['user-custom-mcp'], {
      type: 'stdio',
      command: 'user-mcp',
      args: ['--serve'],
    });

    const codexTomlAfter = fs.readFileSync(codexTomlPath, 'utf8');
    assert.match(codexTomlAfter, /^user_custom_flag = true/m);
    assert.match(codexTomlAfter, /^\[profiles\.user_custom\]/m);
    assert.match(codexTomlAfter, /^\[mcp_servers\.user_custom\]/m);

    const codexHooksAfter = assertValidJsonNoPlaceholders(codexHooksPath);
    assert.ok(
      codexHooksAfter.hooks?.Stop?.some((g) =>
        (g.hooks || []).some((h) => h.command === 'echo user-codex-stop')
      )
    );

    assert.equal(fs.readFileSync(ocConfPath, 'utf8'), customOcConf);
    assert.ok(fs.existsSync(path.join(iso.homeDir, '.config', 'opencode', 'opencode.agent-system.jsonc')));
    assert.equal(fs.readFileSync(ocPkgPath, 'utf8'), customOcPkg);

    const t3SettingsAfter = assertValidJsonNoPlaceholders(t3SettingsPath);
    assert.equal(t3SettingsAfter.userCustomT3Flag, 'keep-t3-setting');

    const t3ClientAfter = assertValidJsonNoPlaceholders(t3ClientPath);
    assert.deepEqual(t3ClientAfter.voiceMicrophones, ['Studio Condenser Mic']);
    assert.equal(t3ClientAfter.voiceMicrophone, 'Studio Condenser Mic');
    assert.deepEqual(t3ClientAfter.favorites, ['C:/projects/favorite-repo']);
    assert.equal(t3ClientAfter.userClientCustom, 42);

    const geminiCfgAfter = assertValidJsonNoPlaceholders(geminiCfgPath);
    assert.equal(geminiCfgAfter.userCustomGemini, 'preserved');

    assert.equal(fs.readFileSync(rtkFiltersPath, 'utf8'), customRtk);
  } finally {
    iso.cleanup();
  }
});

test('verify detects missing active skill even when extra skills keep count above baseline', () => {
  const iso = createIsolatedHome('agent-sys-missing-skill-');
  try {
    const installRes = runNode(INSTALL_SCRIPT, [], { env: iso.env });
    assert.equal(installRes.status, 0, `install.mjs failed: ${installRes.stderr || installRes.stdout}`);

    const skillsDir = path.join(iso.homeDir, '.agents', 'skills');
    const repoCount = listSkillDirs(path.join(REPO_ROOT, 'skills')).length;

    // Remove a skill NOT referenced in router WEIGHTED_RULES so verify.mjs itself must catch the missing repo skill
    const removedSkill = 'bro';
    fs.rmSync(path.join(skillsDir, removedSkill), { recursive: true, force: true });
    fs.rmSync(path.join(iso.homeDir, '.claude', 'skills', removedSkill), { recursive: true, force: true });

    // Add extra dummy skills so total active skill count exceeds repoCount
    for (const extraName of ['extra-dummy-skill-one', 'extra-dummy-skill-two', 'extra-dummy-skill-three']) {
      const d = path.join(skillsDir, extraName);
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(
        path.join(d, 'SKILL.md'),
        `---\nname: ${extraName}\ndescription: Extra user-added dummy skill for verify coverage.\n---\nBody.\n`
      );
    }

    const supportFiles = ['council/sources/upstream.md', 'babysit-pr/scripts/pr-wait'];
    for (const file of supportFiles) fs.unlinkSync(path.join(skillsDir, file));

    const afterCount = listSkillDirs(skillsDir).length;
    assert.ok(afterCount > repoCount, `expected ${afterCount} > ${repoCount}`);

    const verifyRes = runNode(VERIFY_SCRIPT, [], { env: iso.env });
    assert.notEqual(verifyRes.status, 0, 'verify.mjs must fail when a repo skill is missing even if extras exceed count');
    for (const file of supportFiles) {
      assert.ok((verifyRes.stdout + verifyRes.stderr).includes(path.normalize(file)), file);
    }
    assert.match(
      `${verifyRes.stdout}\n${verifyRes.stderr}`,
      new RegExp(removedSkill),
      `verify.mjs failure output should name missing skill "${removedSkill}"`
    );
  } finally {
    iso.cleanup();
  }
});

test('--tools=codex installs codex without Claude shim', () => {
  const iso = createIsolatedHome('agent-sys-codex-only-');
  try {
    const installRes = runNode(INSTALL_SCRIPT, ['--tools=codex'], { env: iso.env });
    assert.equal(
      installRes.status,
      0,
      `install.mjs --tools=codex failed:\nSTDOUT:\n${installRes.stdout}\nSTDERR:\n${installRes.stderr}`
    );
    assert.match(installRes.stdout, /Verification PASSED\./);

    const verifyRes = runNode(VERIFY_SCRIPT, ['--tools=codex'], { env: iso.env });
    assert.equal(
      verifyRes.status,
      0,
      `verify.mjs --tools=codex failed:\nSTDOUT:\n${verifyRes.stdout}\nSTDERR:\n${verifyRes.stderr}`
    );

    // Codex files & canonical router present and synced
    const canonicalAgents = path.join(iso.homeDir, '.agents', 'AGENTS.md');
    const codexAgents = path.join(iso.homeDir, '.codex', 'AGENTS.md');
    const canonicalRouter = path.join(iso.homeDir, '.agents', 'scripts', 'skill-router.js');
    assert.ok(fs.existsSync(canonicalAgents));
    assert.ok(fs.existsSync(codexAgents));
    assert.equal(sha256File(codexAgents), sha256File(canonicalAgents));
    assert.ok(fs.existsSync(canonicalRouter));
    assert.ok(fs.existsSync(path.join(iso.homeDir, '.codex', 'config.toml')));

    const codexHooks = assertValidJsonNoPlaceholders(path.join(iso.homeDir, '.codex', 'hooks.json'));
    const userPromptCommands = (codexHooks.hooks?.UserPromptSubmit || [])
      .flatMap((g) => g.hooks || [])
      .map((h) => String(h.command || ''));
    assert.ok(
      userPromptCommands.some((cmd) => cmd.includes('.agents/scripts/skill-router.js')),
      `Expected Codex hooks.json to invoke canonical .agents/scripts/skill-router.js, got: ${JSON.stringify(userPromptCommands)}`
    );
    assert.ok(
      userPromptCommands.every((cmd) => !cmd.includes('.claude/hooks/skill-router.js')),
      `Codex hooks.json must not reference Claude shim: ${JSON.stringify(userPromptCommands)}`
    );

    const repoCount = listSkillDirs(path.join(REPO_ROOT, 'skills')).length;
    assert.ok(listSkillDirs(path.join(iso.homeDir, '.agents', 'skills')).length === repoCount);
    assert.equal(fs.existsSync(path.join(iso.homeDir, '.agents', 'skills-archive')), false);

    // No Claude shim or Claude/other unselected tool directories created
    assert.equal(fs.existsSync(path.join(iso.homeDir, '.claude', 'hooks', 'skill-router.js')), false);
    assert.equal(fs.existsSync(path.join(iso.homeDir, '.claude')), false);
    assert.equal(fs.existsSync(path.join(iso.homeDir, '.config', 'opencode')), false);
    assert.equal(fs.existsSync(path.join(iso.homeDir, '.gemini')), false);
    assert.equal(fs.existsSync(path.join(iso.homeDir, '.t3')), false);
    assert.equal(fs.existsSync(path.join(iso.homeDir, '.rtk')), false);
  } finally {
    iso.cleanup();
  }
});
