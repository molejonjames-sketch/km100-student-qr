# Automates Vercel setup for the KM100 Student QR project.
# Reads Supabase values from .env, adds them to Vercel, then redeploys.
# Usage (in this folder):
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-vercel.ps1

$ErrorActionPreference = 'Stop'
$project = 'km100-student-qr'

function Invoke-Vercel {
  param([string[]]$VercelArgs)
  & npx --yes vercel@latest @VercelArgs
  if ($LASTEXITCODE -ne 0) {
    throw "Vercel command failed: vercel $($VercelArgs -join ' ')"
  }
}

Write-Host ""
Write-Host "=== KM100 Vercel setup ===" -ForegroundColor Cyan

$envPath = Join-Path $PSScriptRoot '.env'
if (-not (Test-Path -LiteralPath $envPath)) {
  throw "Missing .env file at $envPath"
}

$config = @{}
Get-Content -LiteralPath $envPath | ForEach-Object {
  if ($_ -match '^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$') {
    $config[$matches[1]] = $matches[2]
  }
}

$vars = [ordered]@{
  'VITE_KM100_STUDENT_QR_SUPABASE_URL'      = $config['VITE_KM100_STUDENT_QR_SUPABASE_URL']
  'VITE_KM100_STUDENT_QR_SUPABASE_ANON_KEY' = $config['VITE_KM100_STUDENT_QR_SUPABASE_ANON_KEY']
}

foreach ($name in $vars.Keys) {
  if ([string]::IsNullOrWhiteSpace($vars[$name])) {
    throw "$name is empty in .env"
  }
}

Write-Host ""
Write-Host "Step 1/4: Sign in to Vercel." -ForegroundColor Yellow
Write-Host "A browser tab may open. Approve the login, then return to this window."
Invoke-Vercel @('login')

Write-Host ""
Write-Host "Step 2/4: Linking this folder to the '$project' project..." -ForegroundColor Yellow
Invoke-Vercel @('link','--yes','--project',$project)

Write-Host ""
Write-Host "Step 3/4: Adding Supabase variables to Production, Preview and Development..." -ForegroundColor Yellow
foreach ($name in $vars.Keys) {
  Invoke-Vercel @('env','add',$name,'--value',$vars[$name],'--environment','production,preview,development','--force','--no-sensitive','--yes')
  Write-Host "  Added $name" -ForegroundColor Green
}

Write-Host ""
Write-Host "Step 4/4: Redeploying to production (this can take a minute)..." -ForegroundColor Yellow
Invoke-Vercel @('--prod','--yes')

Write-Host ""
Write-Host "Done! Open https://$project.vercel.app in a new tab." -ForegroundColor Green
Write-Host "If the demo banner is still there, do a hard refresh: Ctrl+Shift+R"
