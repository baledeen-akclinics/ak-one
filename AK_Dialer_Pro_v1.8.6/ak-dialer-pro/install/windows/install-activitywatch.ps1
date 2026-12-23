# AK Dialer Pro — install ActivityWatch (free, open-source) on an agent PC and let the dialer read it.
# Run once per PC in an elevated PowerShell:   powershell -ExecutionPolicy Bypass -File install-activitywatch.ps1 -DialerUrl http://192.168.1.10:8080
# What it does: downloads the official ActivityWatch installer from GitHub, installs it silently, allows the dialer's
# address to read today's totals (CORS), and starts it with Windows. It records app/window time and keyboard/mouse idle only.
param(
  [Parameter(Mandatory=$true)][string]$DialerUrl,
  [string]$Installer = "",         # optional: path to a setup .exe you already downloaded (offline install)
  [switch]$NoWhatsAppCounter       # skip the AK WhatsApp Counter (WhatsApp Web message & call counts)
)
$ErrorActionPreference = "Stop"
$DialerUrl = $DialerUrl.TrimEnd('/')
if (-not $Installer) {
  $Installer = Join-Path $env:TEMP "activitywatch-setup.exe"
  $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/ActivityWatch/activitywatch/releases/latest" -UseBasicParsing
  $asset = $rel.assets | Where-Object { $_.name -match "windows.*setup\.exe$" } | Select-Object -First 1
  if (-not $asset) { throw "Could not find the Windows installer in the latest ActivityWatch release — download it from activitywatch.net and pass -Installer <path>" }
  $url = $asset.browser_download_url
  Write-Host "Downloading $url"
  Invoke-WebRequest -Uri $url -OutFile $Installer -UseBasicParsing
}
Write-Host "Installing ActivityWatch silently..."
Start-Process -FilePath $Installer -ArgumentList "/VERYSILENT","/SUPPRESSMSGBOXES","/NORESTART" -Wait

# Allow the dialer page to read the local API (both server variants read their own config file)
$cfgDirs = @("$env:LOCALAPPDATA\activitywatch\activitywatch\aw-server", "$env:APPDATA\activitywatch\aw-server-rust")
foreach ($d in $cfgDirs) {
  New-Item -ItemType Directory -Force -Path $d | Out-Null
  if ($d -like "*rust*") { Set-Content -Path (Join-Path $d "config.toml") -Value "cors = [`"$DialerUrl`"]`n" -Encoding UTF8 }
  else { Set-Content -Path (Join-Path $d "aw-server.toml") -Value "[server]`ncors_origins = `"$DialerUrl`"`n" -Encoding UTF8 }
}
# Start with Windows for every user who signs in to this PC
$exe = @("$env:ProgramFiles\ActivityWatch\aw-qt.exe", "${env:ProgramFiles(x86)}\ActivityWatch\aw-qt.exe", "$env:LOCALAPPDATA\Programs\ActivityWatch\aw-qt.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($exe) {
  $startup = [Environment]::GetFolderPath("CommonStartup")
  $sh = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $startup "ActivityWatch.lnk")); $sh.TargetPath = $exe; $sh.Save()
  Get-Process aw-qt -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Process $exe
  Write-Host "ActivityWatch installed and started: $exe"
} else { Write-Warning "Installed, but aw-qt.exe was not found in the usual folders — start ActivityWatch once from the Start menu." }
# Browser activity: add the free "ActivityWatch Web Watcher" extension to Chrome and Edge for every user of this PC (time per website, domain only)
$webId = "nglaklhklhcoonedhgnpgddginnjdadi;https://clients2.google.com/service/update2/crx"
foreach ($k in @("HKLM:\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist", "HKLM:\SOFTWARE\Policies\Microsoft\Edge\ExtensionInstallForcelist")) {
  New-Item -Path $k -Force | Out-Null
  $vals = (Get-Item -Path $k).Property | ForEach-Object { (Get-ItemProperty -Path $k -Name $_).$_ }
  if ($vals -notcontains $webId) {
    $n = 1; while ((Get-Item -Path $k).Property -contains "$n") { $n++ }
    New-ItemProperty -Path $k -Name "$n" -Value $webId -PropertyType String -Force | Out-Null
  }
}
Write-Host "Web Watcher extension set for Chrome and Edge (it appears after the browser restarts; if it asks for consent the first time, the agent clicks Accept)."
Write-Host "Check: open http://localhost:5600 on this PC. Then sign in to the dialer as the agent; the footer should show 'Activity tracker on'."
Write-Host "If Chrome/Edge asks to allow the dialer to access devices on the local network, click Allow (or set the LocalNetworkAccessAllowedForUrls policy for the dialer address)."

# ---- AK WhatsApp Counter: counts each agent's own WhatsApp Web messages and calls (numbers only) ----
if (-not $NoWhatsAppCounter) {
  $src = Join-Path $PSScriptRoot "wa-counter"; $dst = "C:\ProgramData\AKDialer\wa-counter"
  if (Test-Path $src) {
    New-Item -ItemType Directory -Force -Path $dst | Out-Null
    Copy-Item -Path (Join-Path $src "*") -Destination $dst -Recurse -Force
    $addr = ([Uri]$DialerUrl).Authority   # e.g. 192.168.1.10:8080
    $mf = Join-Path $dst "manifest.json"; (Get-Content $mf -Raw).Replace("DIALER_ADDRESS", $addr) | Set-Content -Path $mf -Encoding UTF8
    # keep agents from switching it off: block "remove" for every user (developer-mode extensions can still be turned off — the dialer then shows "WhatsApp counter not running")
    Write-Host ""
    Write-Host "AK WhatsApp Counter copied to $dst"
    Write-Host "ONE-TIME STEP in Chrome (or Edge) on this PC, signed in as the agent's Windows user:"
    Write-Host "  1. Open chrome://extensions   (Edge: edge://extensions)"
    Write-Host "  2. Turn ON 'Developer mode' (top right)"
    Write-Host "  3. Click 'Load unpacked' and choose the folder $dst"
    Write-Host "  4. Open the AK Dialer and sign in once, then open WhatsApp Web (the green 'My WhatsApp' button)."
    Write-Host "The User-wise view shows the counts within 2 minutes; 'WhatsApp counter not running' means a step was missed."
  } else { Write-Warning "wa-counter folder not found next to this script — copy the whole install\windows folder to the PC" }
}
