# AK Dialer Pro — Windows installer (Windows 10/11 or Windows Server 2022). Right-click → Run with PowerShell (as Administrator).
$ErrorActionPreference = "Stop"
$App = "C:\AKDialer"
$Src = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Write-Host "==> Checking Node.js 22"
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node -or [int]((node -p "process.versions.node.split('.')[0]")) -lt 22) {
  Write-Host "    Installing Node.js LTS with winget..."
  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
  $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
}
Write-Host "==> Copying app to $App"
New-Item -ItemType Directory -Force -Path $App | Out-Null
Copy-Item -Recurse -Force "$Src\server","$Src\public","$Src\install","$Src\package.json" $App
Set-Location $App
try { npm install --omit=dev --no-audit --no-fund } catch { Write-Host "(optional mysql2 not installed — needed only for New-CRM live mode)" }
Write-Host "==> Opening firewall port 8080"
New-NetFirewallRule -DisplayName "AK Dialer Pro 8080" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -ErrorAction SilentlyContinue | Out-Null
Write-Host "==> Registering auto-start at boot"
$action = New-ScheduledTaskAction -Execute "node.exe" -Argument "server\index.js" -WorkingDirectory $App
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit 0
Register-ScheduledTask -TaskName "AKDialerPro" -Action $action -Trigger $trigger -Settings $settings -User "SYSTEM" -RunLevel Highest -Force | Out-Null
Start-ScheduledTask -TaskName "AKDialerPro"
$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut("$env:PUBLIC\Desktop\AK Dialer Pro.url"); $s.TargetPath = "http://localhost:8080"; $s.Save()
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "127.*" -and $_.PrefixOrigin -ne "WellKnown" } | Select-Object -First 1).IPAddress
Write-Host ""
Write-Host "  AK Dialer Pro is running:  http://$ip`:8080   (shortcut added to the desktop)"
Write-Host "  First sign-in: admin / Admin@2026 - change every default password before go-live."
