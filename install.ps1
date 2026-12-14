$ErrorActionPreference = "Stop"

$RepoUrl = "https://github.com/YulenJade/opencode-for-antigravity.git"
$PluginDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\opencode"

Write-Host "==> OpenCode for Antigravity Installer (Windows)" -ForegroundColor Cyan

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Error "git is required. Please install Git for Windows first."
    exit 1
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Warning "node not found in PATH. Node.js 22+ is recommended for zero-dependency live sync."
}

$OpenCodeFound = (Get-Command opencode -ErrorAction SilentlyContinue) -or
    (Test-Path (Join-Path $env:USERPROFILE ".opencode\bin\opencode.exe")) -or
    (Test-Path (Join-Path $env:LOCALAPPDATA "Programs\opencode\opencode.exe"))

if (-not $OpenCodeFound) {
    Write-Warning "opencode CLI not detected yet. Install it from https://opencode.ai and run 'opencode auth login'."
}

$ParentDir = Split-Path -Parent $PluginDir
if (-not (Test-Path $ParentDir)) {
    New-Item -ItemType Directory -Path $ParentDir -Force | Out-Null
}

if (Test-Path (Join-Path $PluginDir ".git")) {
    Write-Host "==> Updating existing plugin in $PluginDir..."
    git -C $PluginDir pull --ff-only
} else {
    if (Test-Path $PluginDir) {
        Write-Error "$PluginDir already exists and is not a git repository. Please back it up or remove it first."
        exit 1
    }
    Write-Host "==> Cloning plugin into $PluginDir..."
    git clone $RepoUrl $PluginDir
}

Write-Host ""
Write-Host "Done! Next steps:" -ForegroundColor Green
Write-Host "  1. In Antigravity Settings -> General -> Permissions -> Advanced -> Tool permissions -> Terminal commands, allow 'opencode'."
Write-Host "  2. Restart Antigravity Desktop if the OpenCode Console side pane does not appear immediately."
