$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $projectRoot '.env'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker Desktop or Docker Engine with Compose v2 is required.' }
docker compose version | Out-Null
if (-not (Test-Path -LiteralPath $envPath)) {
  function New-Secret([int]$bytes = 32) { [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes($bytes)).Replace('+','-').Replace('/','_').TrimEnd('=') }
  $fieldKey = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
  $content = @(
    'APP_PORT=8081'
    "POSTGRES_PASSWORD=$(New-Secret 36)"
    "REDIS_PASSWORD=$(New-Secret 36)"
    'MINIO_ROOT_USER=jeevaniti-storage-admin'
    "MINIO_ROOT_PASSWORD=$(New-Secret 36)"
    "AUTH_TOKEN_SECRET=$(New-Secret 48)"
    "FIELD_ENCRYPTION_KEY=$fieldKey"
    'AUTH_TOKEN_TTL_SECONDS=86400'
    'DB_SSL=disable'
    'TRUST_PROXY=false'
  )
  [IO.File]::WriteAllLines($envPath,$content,[Text.UTF8Encoding]::new($false))
  Write-Host 'Created .env with cryptographically random local production secrets.' -ForegroundColor Green
} else { Write-Host 'Using existing .env; secrets were not overwritten.' -ForegroundColor Yellow }
Push-Location $projectRoot
try {
  docker compose up -d --build
  docker compose ps
  Write-Host 'Drishti production stack is starting at http://localhost:8081' -ForegroundColor Green
  Write-Host 'Run: docker compose logs -f app' -ForegroundColor Cyan
} finally { Pop-Location }
