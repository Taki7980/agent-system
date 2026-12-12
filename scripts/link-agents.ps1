# Wires the canonical agent home (~/.agents) into Claude Code, Codex, OpenCode, and Antigravity.
# Works in both Windows PowerShell 5.1 and PowerShell 7+. Idempotent.
$ErrorActionPreference = 'Stop'
$src = Join-Path $HOME '.agents\skills'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Get-FileSha256($path) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $fs = [System.IO.File]::OpenRead($path)
    try {
        return ([System.BitConverter]::ToString($sha.ComputeHash($fs))).Replace('-', '').ToLowerInvariant()
    } finally {
        $fs.Dispose()
        $sha.Dispose()
    }
}

function SkillNames($roots) {
    $roots | Where-Object { $_ -and (Test-Path $_) } | ForEach-Object {
        Get-ChildItem $_ -Recurse -Force -Filter SKILL.md -File -ErrorAction SilentlyContinue |
            ForEach-Object {
                $m = Select-String -Path $_.FullName -Pattern '^name:\s*["'']?([^"''\s]+)' -List
                if ($m) { $m.Matches[0].Groups[1].Value } else { $_.Directory.Name }
            }
    } | Sort-Object -Unique
}

# 1. Sync Claude skill junctions (skip Codex-only & plugin-bundled duplicates; clean dead links and .trash)
$installedPluginsPath = Join-Path $HOME '.claude\plugins\installed_plugins.json'
$claudePlugins = @()
if (Test-Path $installedPluginsPath) {
    $claudePlugins = (Get-Content $installedPluginsPath -Raw | ConvertFrom-Json).plugins.PSObject.Properties.Value.installPath
}
$targets = @(
    @{ Name = 'claude'; Dir = Join-Path $HOME '.claude\skills'
       Native = SkillNames (@($claudePlugins) + (Join-Path $HOME '.claude\skills\synced')) }
)

$codexOnly = '^(artifact-template-|figma-)|^(control-in-app-browser|imagegen|openai-docs|plugin-creator|plugin-management|skill-installer|template-creator|yeet|gmail|slack|documents|presentations|spreadsheets|pdf)$'
$allSkills = @(Get-ChildItem $src -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'SKILL.md') })
[Array]::Sort($allSkills, [System.Comparison[System.IO.DirectoryInfo]]{ param($a, $b) [string]::CompareOrdinal($a.Name, $b.Name) })
$skills = $allSkills | Where-Object { $_.Name -notmatch $codexOnly }

foreach ($t in $targets) {
    New-Item -ItemType Directory -Force $t.Dir | Out-Null
    $trashDir = Join-Path $t.Dir '.trash'
    if (Test-Path $trashDir) { Remove-Item -Recurse -Force $trashDir; "[$($t.Name)] removed .trash" }

    Get-ChildItem $t.Dir -Force | Where-Object {
        $_.LinkType -eq 'Junction' -and "$($_.Target)".StartsWith($src) -and (
            -not (Test-Path "$($_.Target)") -or $_.Name -match $codexOnly -or $_.Name -in $t.Native
        )
    } | ForEach-Object { $_.Delete(); "[$($t.Name)] unlinked $($_.Name)" }

    $added = 0; $skipped = @()
    foreach ($s in $skills) {
        $link = Join-Path $t.Dir $s.Name
        if (Test-Path $link) { continue }
        if ($s.Name -in $t.Native) { $skipped += $s.Name; continue }
        New-Item -ItemType Junction -Path $link -Target $s.FullName | Out-Null
        if (-not (Test-Path (Join-Path $link 'SKILL.md'))) { throw "broken link: $link" }
        $added++
    }
    "[$($t.Name)] linked $added new; skipped (native plugin copy): $($skipped -join ', ')"
}

# 2. Hardlink canonical AGENTS.md into Codex, OpenCode, and Antigravity; verify Claude import
$rules = Join-Path $HOME '.agents\AGENTS.md'
$rulesHash = Get-FileSha256 $rules
$rulesTargets = @(
    (Join-Path $HOME '.codex\AGENTS.md'),
    (Join-Path $HOME '.config\opencode\AGENTS.md'),
    (Join-Path $HOME '.gemini\config\plugins\dev-efficiency\rules\AGENTS.md')
)
foreach ($dst in $rulesTargets) {
    $parent = Split-Path $dst -Parent
    if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Force $parent | Out-Null }
    $exists = Test-Path $dst
    $same = $exists -and ((Get-FileSha256 $dst) -eq $rulesHash)
    if ($same -and (Get-Item $dst).LinkType -eq 'HardLink') { continue }
    if ($exists -and -not $same -and (Get-Item $dst).LastWriteTime -gt (Get-Item $rules).LastWriteTime) {
        $bak = "$dst.bak-$(Get-Date -Format yyyyMMddHHmmss)"
        Move-Item $dst $bak; "[rules] WARNING: $dst differed from canonical; saved to $bak"
    } elseif ($exists) { Remove-Item $dst -Force }
    New-Item -ItemType HardLink -Path $dst -Target $rules | Out-Null
    "[rules] linked $dst"
}

$claudeMd = Join-Path $HOME '.claude\CLAUDE.md'
if (-not (Test-Path $claudeMd) -or ((Get-Content $claudeMd -TotalCount 1) -notmatch '@~/.agents/AGENTS\.md')) {
    throw "[rules] WARNING: $claudeMd does not import @~/.agents/AGENTS.md on line 1"
}

# 3. Auto-sync Claude settings.json skillOverrides so every library skill stays user-invocable-only (0 static tokens)
$claudeSettings = Join-Path $HOME '.claude\settings.json'
if (Test-Path $claudeSettings) {
    $syncOverridesJs = @'
const fs = require("fs");
const [settingsPath, skillsDir] = process.argv.slice(2);
const cfg = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
const libSkills = fs.readdirSync(skillsDir, { withFileTypes: true })
  .filter(d => d.isDirectory() && fs.existsSync(require("path").join(skillsDir, d.name, "SKILL.md")))
  .map(d => d.name)
  .sort();
const next = { ...(cfg.skillOverrides || {}) };
let changed = 0;
for (const name of libSkills) {
  if (next[name] !== "user-invocable-only") {
    next[name] = "user-invocable-only";
    changed++;
  }
}
if (changed > 0) {
  cfg.skillOverrides = next;
  fs.writeFileSync(settingsPath, JSON.stringify(cfg, null, 2) + "\n", "utf8");
}
console.log("[claude] skillOverrides synced (" + libSkills.length + " library skills, " + changed + " updated)");
'@
    $syncOverridesJs | node - $claudeSettings $src
    if ($LASTEXITCODE -ne 0) { throw "failed syncing Claude skillOverrides" }
}

# 4. Auto-sync Codex config.toml managed skills block (disables static catalog; skill-router handles discovery)
$codexToml = Join-Path $HOME '.codex\config.toml'
if (Test-Path $codexToml) {
    $raw = [System.IO.File]::ReadAllText($codexToml)
    $begin = '# BEGIN MANAGED SKILLS'
    $end = '# END MANAGED SKILLS'
    $entries = New-Object System.Collections.Generic.List[string]
    $entries.Add($begin)
    $entries.Add('# Auto-generated by ~/.agents/link-agents.ps1. Skill router supplies hints per prompt.')
    foreach ($s in $allSkills) {
        $skillMd = Join-Path $s.FullName 'SKILL.md'
        $entries.Add('[[skills.config]]')
        $entries.Add("path = '$skillMd'")
        $entries.Add('enabled = false')
        $entries.Add('')
    }
    $entries.Add($end)
    $nl = if ($raw.Contains("`r`n")) { "`r`n" } else { "`n" }
    $block = ($entries -join $nl)
    $pattern = "(?s)$([regex]::Escape($begin)).*?$([regex]::Escape($end))"
    if ($raw -match $pattern) {
        $updated = [regex]::Replace($raw, $pattern, $block)
    } else {
        $updated = $raw.TrimEnd() + $nl + $nl + $block + $nl
    }
    if ($updated -ne $raw) {
        [System.IO.File]::WriteAllText($codexToml, $updated, $utf8NoBom)
        "[codex] synced $($allSkills.Count) disabled skills in config.toml"
    } else {
        "[codex] config.toml already up to date ($($allSkills.Count) skills disabled)"
    }
}

# 5. Validate skill library & router integrity
$router = Join-Path $HOME '.agents\scripts\skill-router.js'
node $router --audit
if ($LASTEXITCODE -ne 0) { throw "skill-router --audit failed" }
