# Keeps T3 Code (Beta) running in the background with a system-tray icon on Windows.
# T3 Code on Windows has no native service mode and the desktop app quits when its window closes,
# so this supervisor wraps the desktop app:
#   - logon: starts T3 Code hidden (window goes to the tray, not the taskbar)
#   - minimize: window hides to the tray
#   - window X / app quit: T3 Code is relaunched hidden, so it stays available
#   - tray menu "Quit T3 Code": real exit (app and supervisor)
# Start from Startup\T3 Code Tray.vbs; toggle "T3 Code Tray" in Settings > Apps > Startup.
param([switch]$Show)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

$exe = Join-Path $env:LOCALAPPDATA 'Programs\t3code\T3 Code (Beta).exe'
$logFile = Join-Path $HOME '.t3\userdata\logs\t3code-tray.log'
New-Item -ItemType Directory -Force (Split-Path $logFile) | Out-Null
function Write-Log($msg) { Add-Content $logFile "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $msg" }

$mutex = New-Object System.Threading.Mutex($false, 'Local\T3CodeTraySupervisor')
if (-not $mutex.WaitOne(0)) { exit 0 }  # one supervisor per user session

Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class T3Win {
    delegate bool EnumProc(IntPtr h, IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr p);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    // Top-level, titled, unowned window of the process: Electron's main BrowserWindow.
    public static IntPtr FindMain(uint targetPid, bool visibleOnly) {
        IntPtr found = IntPtr.Zero;
        EnumWindows((h, p) => {
            uint pid; GetWindowThreadProcessId(h, out pid);
            if (pid == targetPid && GetWindow(h, 4) == IntPtr.Zero && GetWindowTextLength(h) > 0
                && (!visibleOnly || IsWindowVisible(h))) { found = h; return false; }
            return true;
        }, IntPtr.Zero);
        return found;
    }
}
'@

$script:proc = $null      # Electron main process
$script:hwnd = [IntPtr]::Zero
$script:hideNext = -not $Show
$script:quitting = $false

function Get-MainProcess {
    # The Electron main process is the one launched without a --type= switch.
    $p = Get-CimInstance Win32_Process -Filter "Name='T3 Code (Beta).exe'" |
        Where-Object { $_.CommandLine -notmatch '--type=' } | Select-Object -First 1
    if ($p) { Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue }
}

function Start-T3([bool]$hidden) {
    $script:hideNext = $hidden
    $script:hwnd = [IntPtr]::Zero
    $script:proc = Start-Process -FilePath $exe -PassThru
    Write-Log "started T3 Code pid=$($script:proc.Id) hidden=$hidden"
}

function Show-T3 {
    if (-not $script:proc -or $script:proc.HasExited) { Start-T3 $false; return }
    $script:hideNext = $false
    if ($script:hwnd -eq [IntPtr]::Zero) { $script:hwnd = [T3Win]::FindMain([uint32]$script:proc.Id, $false) }
    if ($script:hwnd -ne [IntPtr]::Zero) {
        [void][T3Win]::ShowWindow($script:hwnd, 5)   # SW_SHOW
        [void][T3Win]::ShowWindow($script:hwnd, 9)   # SW_RESTORE
        [void][T3Win]::SetForegroundWindow($script:hwnd)
    }
}

$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = [System.Drawing.Icon]::ExtractAssociatedIcon($exe)
$tray.Text = 'T3 Code (running in background)'
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$null = $menu.Items.Add('Open T3 Code', $null, { Show-T3 })
$null = $menu.Items.Add('Hide to tray', $null, {
    if ($script:hwnd -ne [IntPtr]::Zero) { [void][T3Win]::ShowWindow($script:hwnd, 0) } })
$null = $menu.Items.Add('-')
$null = $menu.Items.Add('Quit T3 Code', $null, {
    $script:quitting = $true
    Write-Log 'quit requested from tray'
    if ($script:proc -and -not $script:proc.HasExited) {
        # Graceful close first so the backend flushes its state; force only if it hangs.
        # Hidden windows have no MainWindowHandle, so post WM_CLOSE to the tracked window directly.
        if ($script:hwnd -ne [IntPtr]::Zero) { [void][T3Win]::PostMessage($script:hwnd, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) }
        if (-not $script:proc.WaitForExit(15000)) { $script:proc.Kill() }
    }
    $tray.Visible = $false
    [System.Windows.Forms.Application]::Exit()
})
$tray.ContextMenuStrip = $menu
$tray.add_MouseClick({ param($s, $e) if ($e.Button -eq 'Left') { Show-T3 } })
$tray.Visible = $true

$script:proc = Get-MainProcess
if ($script:proc) {
    $script:hideNext = $false   # user already has it open; adopt, do not hide
    Write-Log "adopted running T3 Code pid=$($script:proc.Id)"
} else {
    Start-T3 (-not $Show)
}

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 1000
$timer.add_Tick({
    try {
        if ($script:quitting) { return }
        if (-not $script:proc -or $script:proc.HasExited) {
            # Closed with X or quit from the app menu. A copy the user started themselves counts as running.
            $script:proc = Get-MainProcess
            if (-not $script:proc) { Write-Log 'T3 Code exited; relaunching hidden'; Start-T3 $true }
            $script:hwnd = [IntPtr]::Zero
            return
        }
        if ($script:hwnd -eq [IntPtr]::Zero) {
            $script:hwnd = [T3Win]::FindMain([uint32]$script:proc.Id, $true)
            if ($script:hwnd -eq [IntPtr]::Zero) { return }
        }
        if ($script:hideNext) {
            [void][T3Win]::ShowWindow($script:hwnd, 0)   # SW_HIDE
            $script:hideNext = $false
            return
        }
        if ([T3Win]::IsWindowVisible($script:hwnd) -and [T3Win]::IsIconic($script:hwnd)) {
            [void][T3Win]::ShowWindow($script:hwnd, 0)   # minimized -> tray
        }
    } catch { Write-Log "tick error: $_" }
})
$timer.Start()

try { [System.Windows.Forms.Application]::Run() }
finally { $tray.Dispose(); $mutex.ReleaseMutex(); $mutex.Dispose() }
