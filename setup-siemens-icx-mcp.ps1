# Add the siemens-icx MCP server to Claude Desktop (Windows)
# Run: right-click this file > "Run with PowerShell"
$ErrorActionPreference = "Stop"

Write-Host "Closing Claude Desktop..."
Get-Process -Name "Claude" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2

$cfg = "$env:APPDATA\Claude\claude_desktop_config.json"
New-Item -ItemType Directory -Force -Path (Split-Path $cfg) | Out-Null
if (Test-Path $cfg) {
    Copy-Item $cfg "$cfg.bak" -Force
    $j = Get-Content $cfg -Raw | ConvertFrom-Json
    if (-not $j) { $j = [pscustomobject]@{} }
} else {
    $j = [pscustomobject]@{}
}
if (-not $j.mcpServers) {
    $j | Add-Member -NotePropertyName mcpServers -NotePropertyValue ([pscustomobject]@{}) -Force
}
$j.mcpServers | Add-Member -NotePropertyName "siemens-icx" -NotePropertyValue ([pscustomobject]@{
    command = "npx"
    args    = @("-y", "mcp-remote", "https://gs.siemens-icx.com.cn:8945/mcp")
}) -Force
$j | ConvertTo-Json -Depth 10 | Set-Content $cfg -Encoding UTF8
Write-Host "Config written to $cfg (backup: $cfg.bak)"
Get-Content $cfg

if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
    Write-Host "`nWARNING: Node.js (npx) not found. Install the LTS version from https://nodejs.org, then reopen Claude." -ForegroundColor Yellow
}

Write-Host "`nTesting connection to the MCP server..."
try {
    $r = Invoke-WebRequest -Uri "https://gs.siemens-icx.com.cn:8945/mcp" -Method Get -TimeoutSec 15 -UseBasicParsing
    Write-Host "Reachable (HTTP $($r.StatusCode))." -ForegroundColor Green
} catch {
    if ($_.Exception.Response) {
        Write-Host "Reachable (HTTP $([int]$_.Exception.Response.StatusCode))." -ForegroundColor Green
    } else {
        Write-Host "NOT reachable: $($_.Exception.Message)`nTry connecting to your company VPN first." -ForegroundColor Red
    }
}

$exe = "$env:LOCALAPPDATA\AnthropicClaude\claude.exe"
if (Test-Path $exe) { Start-Process $exe; Write-Host "`nClaude Desktop restarted." }
else { Write-Host "`nPlease reopen Claude Desktop manually." }
Read-Host "`nPress Enter to close"
