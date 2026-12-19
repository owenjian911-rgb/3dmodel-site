# Add the siemens-icx MCP server to Claude Desktop and Claude Code (Windows)
# Usage: right-click this file > "Run with PowerShell"
$ErrorActionPreference = "Stop"
$url = "https://gs.siemens-icx.com.cn:8945/mcp"

function Done { Read-Host "`nPress Enter to close"; exit }

# 1. Connection test
Write-Host "[1/5] Testing connection to $url ..." -ForegroundColor Cyan
$out = & curl.exe -s -o NUL -w "%{http_code}" --max-time 15 $url 2>&1
if ($LASTEXITCODE -ne 0 -or $out -eq "000") {
    Write-Host "NOT reachable (curl exit $LASTEXITCODE). Connect to your company VPN first, then run this script again." -ForegroundColor Red
    Done
}
Write-Host "Reachable (HTTP $out)." -ForegroundColor Green

# 2. Node.js check
Write-Host "`n[2/5] Checking Node.js (npx) ..." -ForegroundColor Cyan
if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
    Write-Host "npx not found. Install the LTS version from https://nodejs.org, reopen PowerShell, then run this script again." -ForegroundColor Red
    Done
}
Write-Host "npx $(& npx --version)" -ForegroundColor Green

# 3. Claude Desktop config (backup, keep existing settings, write UTF-8 without BOM)
Write-Host "`n[3/5] Updating Claude Desktop config ..." -ForegroundColor Cyan
$cfg = "$env:APPDATA\Claude\claude_desktop_config.json"
New-Item -ItemType Directory -Force -Path (Split-Path $cfg) | Out-Null
$j = $null
if (Test-Path $cfg) {
    Copy-Item $cfg "$cfg.bak" -Force
    Write-Host "Backup: $cfg.bak"
    $raw = Get-Content $cfg -Raw
    if ($raw -and $raw.Trim()) { $j = $raw | ConvertFrom-Json }
}
if (-not $j) { $j = [pscustomobject]@{} }
if (-not $j.mcpServers) { $j | Add-Member -NotePropertyName mcpServers -NotePropertyValue ([pscustomobject]@{}) -Force }
$j.mcpServers | Add-Member -NotePropertyName "siemens-icx" -NotePropertyValue ([pscustomobject]@{
    command = "npx"
    args    = @("-y", "mcp-remote", $url)
}) -Force
[IO.File]::WriteAllText($cfg, ($j | ConvertTo-Json -Depth 10), (New-Object Text.UTF8Encoding $false))
Write-Host "Written: $cfg" -ForegroundColor Green
Get-Content $cfg

# 4. Claude Code
Write-Host "`n[4/5] Adding to Claude Code ..." -ForegroundColor Cyan
if (Get-Command claude -ErrorAction SilentlyContinue) {
    $ErrorActionPreference = "Continue"
    & claude mcp add --transport http siemens-icx $url
    & claude mcp list
    $ErrorActionPreference = "Stop"
} else {
    Write-Host "'claude' command not found; skipped. Install Claude Code, then run:" -ForegroundColor Yellow
    Write-Host "  claude mcp add --transport http siemens-icx $url"
}

# 5. Reminder
Write-Host "`n[5/5] Fully quit Claude Desktop (tray icon > Quit) and reopen it." -ForegroundColor Cyan
Done
