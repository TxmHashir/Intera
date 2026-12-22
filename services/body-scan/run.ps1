# Start the body-scan service (PowerShell). Same as run.sh, for Windows users.
# Model caches stay in .\.home on this drive — nothing is written to C:.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$env:HOME = Join-Path $PSScriptRoot ".home"
$env:TORCH_HOME = Join-Path $env:HOME "torch"
$env:TMP = Join-Path $PSScriptRoot ".home\tmp"
$env:TEMP = $env:TMP
New-Item -ItemType Directory -Force $env:TMP | Out-Null
if (-not $env:PYOPENGL_PLATFORM) { $env:PYOPENGL_PLATFORM = "nt" }
# Shared secret with the app (git-ignored .env file).
if (Test-Path ".env") {
  Get-Content ".env" | ForEach-Object {
    if ($_ -match "^\s*([A-Z_]+)\s*=\s*(.*)$") { Set-Item -Path "env:$($Matches[1])" -Value $Matches[2] }
  }
}
Write-Host "Starting body-scan service on http://127.0.0.1:8000 (Ctrl+C to stop)..."
& ".\.venv\Scripts\python.exe" -W ignore -m uvicorn server:app --host 127.0.0.1 --port 8000
