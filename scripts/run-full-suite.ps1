param(
  [string]$PgBin = '',
  [string]$RedisDir = '',
  [int]$PgPort = 55432,
  [int]$RedisPort = 56379,
  [string[]]$TestFiles = @()
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

if (-not $PgBin) {
  $candidatePg = Join-Path $root 'PinPilot_Standalone\runtime\postgres\bin'
  if (Test-Path (Join-Path $candidatePg 'initdb.exe')) {
    $PgBin = $candidatePg
  } else {
    throw 'PostgreSQL binaries not found. Pass -PgBin <path-to-postgres-bin>.'
  }
}

if (-not $RedisDir) {
  $candidateRd = Join-Path $root 'PinPilot_Standalone\runtime\redis'
  if (Test-Path (Join-Path $candidateRd 'redis-server.exe')) {
    $RedisDir = $candidateRd
  } else {
    throw 'Redis binaries not found. Pass -RedisDir <path-to-redis>.'
  }
}

$workDir = Join-Path $env:TEMP ("pinpilot-full-suite-" + $PID)
$pgData = Join-Path $workDir 'pgdata'
$rdData = Join-Path $workDir 'rddata'
$pwFile = Join-Path $workDir 'pgpass.txt'

New-Item -ItemType Directory -Force -Path $pgData, $rdData | Out-Null
[System.IO.File]::WriteAllText($pwFile, "pinpilot_secret_password`n", [System.Text.Encoding]::ASCII)

$pgStarted = $false
$rdProc = $null

try {
  & (Join-Path $PgBin 'initdb.exe') -D $pgData -U pinpilot --auth=scram-sha-256 --pwfile=$pwFile -E UTF8 --locale=C | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "initdb failed ($LASTEXITCODE)" }
  Add-Content -Path (Join-Path $pgData 'postgresql.conf') -Value "`nunix_socket_directories = ''`nlisten_addresses = '127.0.0.1'`nshared_buffers = 128MB`nmax_connections = 80`n"
  & (Join-Path $PgBin 'pg_ctl.exe') -D $pgData -l (Join-Path $workDir 'pg.log') -o "-p $PgPort" -w start
  if ($LASTEXITCODE -ne 0) { throw "pg_ctl start failed ($LASTEXITCODE)" }
  $pgStarted = $true

  $env:PGPASSWORD = 'pinpilot_secret_password'
  & (Join-Path $PgBin 'createdb.exe') -h 127.0.0.1 -p $PgPort -U pinpilot pinpilot
  if ($LASTEXITCODE -ne 0) { throw "createdb failed ($LASTEXITCODE)" }

  $rdProc = Start-Process -FilePath (Join-Path $RedisDir 'redis-server.exe') -ArgumentList @('--bind', '127.0.0.1', '--port', "$RedisPort", '--dir', '.', '--save', '60', '1') -WorkingDirectory $rdData -PassThru -WindowStyle Hidden
  for ($i = 0; $i -lt 20; $i++) {
    try {
      if ((& (Join-Path $RedisDir 'redis-cli.exe') -h 127.0.0.1 -p $RedisPort ping) -eq 'PONG') { break }
    } catch {}
    Start-Sleep -Milliseconds 300
  }
  $ping = & (Join-Path $RedisDir 'redis-cli.exe') -h 127.0.0.1 -p $RedisPort ping
  if ($ping -ne 'PONG') { throw "Redis failed to respond to PING: $ping" }

  # Verify Real Redis persistence across process kill and restart
  & (Join-Path $RedisDir 'redis-cli.exe') -h 127.0.0.1 -p $RedisPort set pinpilot:publishing_paused true | Out-Null
  $saveOut = & (Join-Path $RedisDir 'redis-cli.exe') -h 127.0.0.1 -p $RedisPort save
  if ($saveOut -ne 'OK') { throw "Redis SAVE failed: $saveOut" }
  Stop-Process -Id $rdProc.Id -Force
  Start-Sleep -Seconds 1
  $rdProc = Start-Process -FilePath (Join-Path $RedisDir 'redis-server.exe') -ArgumentList @('--bind', '127.0.0.1', '--port', "$RedisPort", '--dir', '.', '--save', '60', '1') -WorkingDirectory $rdData -PassThru -WindowStyle Hidden
  for ($i = 0; $i -lt 20; $i++) {
    try {
      if ((& (Join-Path $RedisDir 'redis-cli.exe') -h 127.0.0.1 -p $RedisPort ping) -eq 'PONG') { break }
    } catch {}
    Start-Sleep -Milliseconds 300
  }
  $restored = & (Join-Path $RedisDir 'redis-cli.exe') -h 127.0.0.1 -p $RedisPort get pinpilot:publishing_paused
  if ($restored -ne 'true') { throw "Redis restart recovery failed (expected 'true', got '$restored')" }
  & (Join-Path $RedisDir 'redis-cli.exe') -h 127.0.0.1 -p $RedisPort del pinpilot:publishing_paused | Out-Null
  Write-Host "Real Redis kill/restart persistence verified cleanly (PONG -> SAVE -> kill -> restart -> restored=true)."

  Push-Location $root
  $env:DATABASE_URL = "postgresql://pinpilot:pinpilot_secret_password@127.0.0.1:$PgPort/pinpilot?schema=public"
  $env:REDIS_HOST = '127.0.0.1'
  $env:REDIS_PORT = "$RedisPort"
  $env:REDIS_URL = "redis://127.0.0.1:$RedisPort"
  $env:RUN_REAL_REDIS_TEST = 'true'
  $env:CHECKPOINT_DISABLE = '1'
  $env:ADMIN_EMAIL = 'admin@pinpilot.ai'
  $env:INITIAL_ADMIN_PASSWORD = 'OwnerSecret2026_TestFixture!'

  & .\packages\database\node_modules\.bin\prisma.cmd migrate deploy --schema packages/database/prisma/schema.prisma
  if ($LASTEXITCODE -ne 0) { throw "prisma migrate deploy failed ($LASTEXITCODE)" }

  & .\packages\database\node_modules\.bin\prisma.cmd migrate diff --from-schema-datasource packages/database/prisma/schema.prisma --to-schema-datamodel packages/database/prisma/schema.prisma --exit-code
  if ($LASTEXITCODE -ne 0) { throw "prisma migrate diff found drift ($LASTEXITCODE)" }

  $prevNodeEnv = $env:NODE_ENV
  $env:NODE_ENV = 'test'
  pnpm --filter @pinpilot/database exec tsx prisma/seed.ts
  $seedExit = $LASTEXITCODE
  if ($null -eq $prevNodeEnv) { Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue } else { $env:NODE_ENV = $prevNodeEnv }
  if ($seedExit -ne 0) { throw "seed failed ($seedExit)" }

  $splitFiles = @($TestFiles | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
  if ($splitFiles.Count -gt 0) {
    & .\node_modules\.bin\vitest.cmd run @splitFiles --no-file-parallelism --testTimeout=120000
  } else {
    & .\node_modules\.bin\vitest.cmd run --no-file-parallelism --testTimeout=45000
  }
  if ($LASTEXITCODE -ne 0) { throw "vitest full suite failed ($LASTEXITCODE)" }
  Pop-Location
} finally {
  if ($rdProc -and !$rdProc.HasExited) {
    Stop-Process -Id $rdProc.Id -Force -ErrorAction SilentlyContinue
  }
  if ($pgStarted) {
    & (Join-Path $PgBin 'pg_ctl.exe') -D $pgData -m fast stop | Out-Null
  }
  if (Test-Path $workDir) {
    Remove-Item -Recurse -Force $workDir -ErrorAction SilentlyContinue
  }
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:RUN_REAL_REDIS_TEST -ErrorAction SilentlyContinue
}
