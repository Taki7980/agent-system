' Starts T3 Code hidden in the system tray at logon (%USERPROFILE%\bin\T3CodeTray.ps1).
' Place in %APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\T3 Code Tray.vbs
Set shell = CreateObject("WScript.Shell")
scriptPath = shell.ExpandEnvironmentStrings("%USERPROFILE%\bin\T3CodeTray.ps1")
shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File """ & scriptPath & """", 0, False
