---
name: windows-powershell-engineering
description: Author and debug safe Windows PowerShell 5.1 and PowerShell 7+ (pwsh) scripts, path quoting, encoding, exit codes, and Pester/PSScriptAnalyzer verification. Use when writing .ps1/.psm1 scripts or running Windows PowerShell commands.
---

# Windows PowerShell Engineering

Write deterministic, safe PowerShell scripts that handle Windows path quirks, version differences (Windows PowerShell 5.1 vs `pwsh` 7+), native exit codes, and UTF-8 encoding reliably.

## 1. Version Awareness & Command Chaining
- Detect runtime early when writing cross-version scripts (`$PSVersionTable.PSVersion.Major -ge 7`).
- **Windows PowerShell 5.1 does not support `&&` or `||`**. Chain steps with `;`, check `$?` or `$LASTEXITCODE`, or set `$ErrorActionPreference = 'Stop'` inside a `try/catch` block.
- Avoid bash flags/utilities (`rm -rf`, `grep -rn`, `head -n`, `tail -n`, `&&`); use `Remove-Item -LiteralPath ...`, `Select-String`, `Select-Object -First/-Last`.

## 2. Safe Quoting, Paths & Native Processes
- Prefer `-LiteralPath` over `-Path` whenever paths may contain `[` or `]` (PowerShell treats `[a]` as a wildcard pattern in `-Path`).
- Use `Join-Path` instead of string concatenation for file paths.
- Pass arguments to native executables via arrays or splatting (`& $exe @args`), never `Invoke-Expression` (which enables command injection).
- Safe subprocess example:

```powershell
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$target = Join-Path $PSScriptRoot 'config.json'
if (-not (Test-Path -LiteralPath $target)) { throw "Missing config: $target" }

$args = @('--check', $target)
& node @args
if ($LASTEXITCODE -ne 0) { throw "node exited with $LASTEXITCODE" }
```

## 3. Encoding, Streams & Error Handling
- PowerShell 5.1 `Out-File` / `>` defaults to UTF-16LE and `Set-Content` defaults to ANSI; always pass `-Encoding utf8` (or `[System.IO.File]::WriteAllText($path, $text, [System.Text.UTF8Encoding]::new($false))` when BOM-free UTF-8 is required across tools).
- Native command failures do **not** trigger PowerShell `catch` unless `$PSNativeCommandUseErrorActionPreference = $true` (7.4+); always inspect `$LASTEXITCODE` explicitly.
- Redirect stderr carefully (`2>&1`): in 5.1, redirected stderr turns into `ErrorRecord` objects in the pipeline; unwrap with `$_ | Out-String` or check `$LASTEXITCODE` rather than `$?`.

## Pitfalls
- **Implicit array unwrapping**: single-item pipeline results unwrap to a scalar unless wrapped in `@(...)`; check `@($items).Count` instead of `$items.Count` in StrictMode.
- **`Invoke-RestMethod` / `Invoke-WebRequest` in 5.1**: parses HTML via IE engine unless `-UseBasicParsing` is supplied.
- **Unscoped `Set-ExecutionPolicy`**: never relax machine-wide execution policy; scope scripts or invoke with `-ExecutionPolicy Bypass` only for trusted local runs.
- **Cmdlet aliases in scripts**: avoid `ls`, `cat`, `curl`, `%`, `?` inside `.ps1`/`.psm1` files; `curl` in 5.1 aliases `Invoke-WebRequest` with incompatible flags.

## Verification
- Syntax and static check: `Invoke-ScriptAnalyzer -Path .\script.ps1 -Severity Warning,Error` (PSScriptAnalyzer) or `[System.Management.Automation.Language.Parser]::ParseFile(...)` when offline.
- Run unit tests with **Pester** (`Invoke-Pester -CI`) using `TestDrive:\` for isolated file assertions.
- Verify scripts under both `powershell.exe -NoProfile -NonInteractive` (5.1) and `pwsh -NoProfile -NonInteractive` (7+) if targeting both runtimes.
