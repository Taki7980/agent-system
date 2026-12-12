# Wires the one canonical agent home (~/.agents) into every tool. Re-run after adding skills
# or if a tool lost its rules. Idempotent.
#  - Skills: ~/.agents/skills. Codex/opencode read it natively;
#    Claude gets per-skill junctions (below), skipping
#    names its own plugins already ship so nothing is listed twice, and Codex-only skills.
#  - Rules: ~/.agents/AGENTS.md. Claude imports it; Codex and opencode
#    can't, so they get hardlinks (below).
$ErrorActionPreference = 'Stop'
$src = Join-Path $HOME '.agents\skills'

function SkillNames($roots) {
    $roots | Where-Object { $_ -and (Test-Path $_) } | ForEach-Object {
        Get-ChildItem $_ -Recurse -Force -Filter SKILL.md -File -ErrorAction SilentlyContinue |
            ForEach-Object {
                # plugins may keep SKILL.md at their root (folder = version), so prefer the frontmatter name
                $m = Select-String -Path $_.FullName -Pattern '^name:\s*["'']?([^"''\s]+)' -List
                if ($m) { $m.Matches[0].Groups[1].Value } else { $_.Directory.Name }
            }
    } | Sort-Object -Unique
}

$pluginsFile = Join-Path $HOME '.claude\plugins\installed_plugins.json'
$claudePlugins = if (Test-Path $pluginsFile) { (Get-Content $pluginsFile -Raw | ConvertFrom-Json).plugins.PSObject.Properties.Value.installPath } else { @() }
$targets = @(
    @{ Name = 'claude';      Dir = Join-Path $HOME '.claude\skills'
       Native = SkillNames (@($claudePlugins) + (Join-Path $HOME '.claude\skills\synced')) }
)

# Codex-app-only skills: they need Codex's artifact/browser/connector tools or a Figma MCP, and
# Claude ships its own docx/pptx/xlsx/pdf skills; linking them only crowds the skill listing budget
$codexOnly = '^(artifact-template-|figma-)|^(control-in-app-browser|imagegen|openai-docs|plugin-creator|plugin-management|skill-installer|template-creator|yeet|gmail|slack|documents|presentations|spreadsheets|pdf)$'
$skills = Get-ChildItem $src -Directory | Where-Object { (Test-Path (Join-Path $_.FullName 'SKILL.md')) -and $_.Name -notmatch $codexOnly }
foreach ($t in $targets) {
    New-Item -ItemType Directory -Force $t.Dir | Out-Null
    # drop links whose canonical skill was removed, is Codex-only, or is now shipped by a plugin
    Get-ChildItem $t.Dir -Force | Where-Object { $_.LinkType -eq 'Junction' -and "$($_.Target)".StartsWith($src) -and (-not (Test-Path "$($_.Target)") -or $_.Name -match $codexOnly -or $_.Name -in $t.Native) } |
        ForEach-Object { $_.Delete(); "[$($t.Name)] unlinked $($_.Name)" }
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

$rules = Join-Path $HOME '.agents\AGENTS.md'
foreach ($dst in (Join-Path $HOME '.codex\AGENTS.md'), (Join-Path $HOME '.config\opencode\AGENTS.md')) {
    $same = (Test-Path $dst) -and (Get-FileHash $dst).Hash -eq (Get-FileHash $rules).Hash
    if ($same -and (Get-Item $dst).LinkType -eq 'HardLink') { continue }
    # editors replace files on save, so editing either side splits the hardlink; only a newer copy holds edits worth keeping
    if ((Test-Path $dst) -and -not $same -and (Get-Item $dst).LastWriteTime -gt (Get-Item $rules).LastWriteTime) {
        $bak = "$dst.bak-$(Get-Date -Format yyyyMMddHHmmss)"
        Move-Item $dst $bak; "[rules] WARNING: $dst differed from canonical; saved to $bak"
    } elseif (Test-Path $dst) { Remove-Item $dst }
    New-Item -ItemType HardLink -Path $dst -Target $rules | Out-Null
    "[rules] linked $dst"
}
