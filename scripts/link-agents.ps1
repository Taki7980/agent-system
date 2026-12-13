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

# 1. Sync Claude skill junctions (include all library skills; skip only enabled native plugin & synced duplicates; clean dead links and .trash)
$installedPluginsPath = Join-Path $HOME '.claude\plugins\installed_plugins.json'
$claudeSettingsPath = Join-Path $HOME '.claude\settings.json'
$enabledPluginIds = $null
if (Test-Path $claudeSettingsPath) {
    $enabledMap = (Get-Content $claudeSettingsPath -Raw | ConvertFrom-Json).enabledPlugins
    if ($enabledMap) {
        $enabledPluginIds = @($enabledMap.PSObject.Properties | Where-Object { $_.Value -eq $true } | ForEach-Object { $_.Name })
    }
}
$claudePlugins = @()
if (Test-Path $installedPluginsPath) {
    $pluginsObj = (Get-Content $installedPluginsPath -Raw | ConvertFrom-Json).plugins
    foreach ($prop in $pluginsObj.PSObject.Properties) {
        if ($null -eq $enabledPluginIds -or $prop.Name -in $enabledPluginIds) {
            $claudePlugins += @($prop.Value.installPath)
        }
    }
}
$syncedRoot = Join-Path $HOME '.claude\skills\synced'
$syncedDirs = @()
if (Test-Path $syncedRoot) {
    $syncedDirs = @(Get-ChildItem $syncedRoot -Recurse -Force -Filter SKILL.md -File -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -notmatch '\\\.staging\\' } |
        ForEach-Object { $_.Directory.FullName })
}
$targets = @(
    @{ Name = 'claude'; Dir = Join-Path $HOME '.claude\skills'
       Native = SkillNames (@($claudePlugins) + @($syncedDirs)) }
)

$allSkills = @(Get-ChildItem $src -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'SKILL.md') })
[Array]::Sort($allSkills, [System.Comparison[System.IO.DirectoryInfo]]{ param($a, $b) [string]::CompareOrdinal($a.Name, $b.Name) })
$skills = $allSkills

foreach ($t in $targets) {
    New-Item -ItemType Directory -Force $t.Dir | Out-Null
    $trashDir = Join-Path $t.Dir '.trash'
    if (Test-Path $trashDir) { Remove-Item -Recurse -Force $trashDir; "[$($t.Name)] removed .trash" }

    Get-ChildItem $t.Dir -Force | Where-Object {
        $_.LinkType -eq 'Junction' -and "$($_.Target)".StartsWith($src) -and (
            -not (Test-Path "$($_.Target)") -or $_.Name -in $t.Native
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

# 4. Ensure Codex config.toml has no disabled managed-skills block so all library skills stay accessible in Codex & T3 Code
$codexToml = Join-Path $HOME '.codex\config.toml'
if (Test-Path $codexToml) {
    $raw = [System.IO.File]::ReadAllText($codexToml)
    $begin = '# BEGIN MANAGED SKILLS'
    $end = '# END MANAGED SKILLS'
    $pattern = "(?s)(?:\r?\n)*$([regex]::Escape($begin)).*?$([regex]::Escape($end))(?:\r?\n)*"
    if ($raw -match $pattern) {
        $nl = if ($raw.Contains("`r`n")) { "`r`n" } else { "`n" }
        $updated = [regex]::Replace($raw, $pattern, $nl + $nl).TrimEnd() + $nl
        [System.IO.File]::WriteAllText($codexToml, $updated, $utf8NoBom)
        "[codex] removed disabled managed-skills block from config.toml ($($allSkills.Count) library skills enabled)"
    } else {
        "[codex] config.toml already has no disabled skills block"
    }
}

# 5. Link canonical skills into Antigravity (~/.gemini/config/skills + skills.json + T3 Code isolated profiles)
$geminiConfigDir = Join-Path $HOME '.gemini\config'
New-Item -ItemType Directory -Force $geminiConfigDir | Out-Null
$geminiSkillsLink = Join-Path $geminiConfigDir 'skills'
$needGeminiSkillsLink = $true
if (Test-Path $geminiSkillsLink) {
    $item = Get-Item $geminiSkillsLink -Force
    if ($item.LinkType -eq 'Junction' -and "$($item.Target)".TrimEnd('\') -eq $src.TrimEnd('\')) {
        $needGeminiSkillsLink = $false
    } else {
        if ($item.LinkType) { $item.Delete() } else { Remove-Item -Recurse -Force $geminiSkillsLink }
    }
}
if ($needGeminiSkillsLink) {
    New-Item -ItemType Junction -Path $geminiSkillsLink -Target $src | Out-Null
    "[antigravity] linked $geminiSkillsLink -> $src"
}

$geminiSkillsJson = Join-Path $geminiConfigDir 'skills.json'
$skillsJsonEntries = @()
$extraSkillRoots = @(
    (Join-Path $src 'build-report\report-to-google-doc\SKILL.md'),
    (Join-Path $src 'build-report\report-to-google-slides\SKILL.md'),
    (Join-Path $src 'build-report\report-to-pdf\SKILL.md'),
    (Join-Path $HOME '.codex\skills\.system'),
    (Join-Path $geminiConfigDir 'plugins\egm\skills'),
    (Join-Path $geminiConfigDir 'plugins\egm\openai\skills')
)
foreach ($p in $extraSkillRoots) {
    if (Test-Path $p) {
        $skillsJsonEntries += @{ path = ($p -replace '\\', '/') }
    }
}
if (Test-Path $syncedRoot) {
    Get-ChildItem $syncedRoot -Recurse -Force -Filter SKILL.md -File -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -notmatch '\\\.staging\\' } |
        Sort-Object FullName |
        ForEach-Object {
            $skillsJsonEntries += @{ path = ($_.FullName -replace '\\', '/') }
        }
}
$skillsJsonContent = (@{ entries = $skillsJsonEntries } | ConvertTo-Json -Depth 4) + "`n"
[System.IO.File]::WriteAllText($geminiSkillsJson, $skillsJsonContent, $utf8NoBom)
"[antigravity] wrote $geminiSkillsJson ($($skillsJsonEntries.Count) entries)"

$t3AgRoot = Join-Path $HOME '.t3\userdata\providers\antigravity'
if (Test-Path $t3AgRoot) {
    $devEfficiencySrc = Join-Path $geminiConfigDir 'plugins\dev-efficiency'
    foreach ($prof in Get-ChildItem $t3AgRoot -Directory -Force) {
        $profCfg = Join-Path $prof.FullName 'config'
        New-Item -ItemType Directory -Force $profCfg | Out-Null

        $profSkills = Join-Path $profCfg 'skills'
        $linkNeeded = $true
        if (Test-Path $profSkills) {
            $it = Get-Item $profSkills -Force
            if ($it.LinkType -eq 'Junction' -and "$($it.Target)".TrimEnd('\') -eq $geminiSkillsLink.TrimEnd('\')) {
                $linkNeeded = $false
            } elseif ($it.LinkType) {
                $it.Delete()
            } else {
                Remove-Item -Recurse -Force $profSkills
            }
        }
        if ($linkNeeded) {
            New-Item -ItemType Junction -Path $profSkills -Target $geminiSkillsLink | Out-Null
            "[t3-antigravity] linked $profSkills -> $geminiSkillsLink"
        }

        [System.IO.File]::WriteAllText((Join-Path $profCfg 'skills.json'), $skillsJsonContent, $utf8NoBom)

        if (Test-Path $devEfficiencySrc) {
            $profPlugins = Join-Path $profCfg 'plugins'
            New-Item -ItemType Directory -Force $profPlugins | Out-Null
            $profDevEff = Join-Path $profPlugins 'dev-efficiency'
            $pluginLinkNeeded = $true
            if (Test-Path $profDevEff) {
                $pit = Get-Item $profDevEff -Force
                if ($pit.LinkType -eq 'Junction' -and "$($pit.Target)".TrimEnd('\') -eq $devEfficiencySrc.TrimEnd('\')) {
                    $pluginLinkNeeded = $false
                } elseif ($pit.LinkType) {
                    $pit.Delete()
                } else {
                    Remove-Item -Recurse -Force $profDevEff
                }
            }
            if ($pluginLinkNeeded) {
                New-Item -ItemType Junction -Path $profDevEff -Target $devEfficiencySrc | Out-Null
                "[t3-antigravity] linked $profDevEff -> $devEfficiencySrc"
            }
        }
    }
}

# 6. Validate skill library & router integrity
$router = Join-Path $HOME '.agents\scripts\skill-router.js'
node $router --audit
if ($LASTEXITCODE -ne 0) { throw "skill-router --audit failed" }
