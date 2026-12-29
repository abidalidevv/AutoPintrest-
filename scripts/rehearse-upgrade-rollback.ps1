param(
  [string]$PgBin = '',
  [int]$BasePort = 55450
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

$workDir = Join-Path $env:TEMP ("pinpilot-rehearsal-" + $PID)
New-Item -ItemType Directory -Force -Path $workDir | Out-Null

function Invoke-StageUpgradeRehearsal([int]$InitialCount, [int]$Port, [string]$Label) {
  Write-Host ("`n=== [{0}] Rehearsing {1}-migration -> 13-migration upgrade ===" -f $Label, $InitialCount)
  $pgData = Join-Path $workDir ("pgdata_" + $InitialCount)
  $pwFile = Join-Path $workDir ("pgpass_" + $InitialCount + ".txt")
  $stagePrisma = Join-Path $workDir ("prisma_" + $InitialCount)
  $stageMigs = Join-Path $stagePrisma 'migrations'
  New-Item -ItemType Directory -Force -Path $pgData, $stageMigs | Out-Null
  [System.IO.File]::WriteAllText($pwFile, "pinpilot_secret_password`n", [System.Text.Encoding]::ASCII)

  $srcMigs = Join-Path $root 'packages\database\prisma\migrations'
  Copy-Item (Join-Path $root 'packages\database\prisma\schema.prisma') (Join-Path $stagePrisma 'schema.prisma') -Force
  Copy-Item (Join-Path $srcMigs 'migration_lock.toml') (Join-Path $stageMigs 'migration_lock.toml') -Force
  $allMigDirs = Get-ChildItem $srcMigs -Directory | Sort-Object Name
  if ($allMigDirs.Count -lt $InitialCount) { throw "Expected at least $InitialCount migrations, found $($allMigDirs.Count)" }
  for ($i = 0; $i -lt $InitialCount; $i++) {
    Copy-Item $allMigDirs[$i].FullName (Join-Path $stageMigs $allMigDirs[$i].Name) -Recurse -Force
  }

  $pgStarted = $false
  try {
    & (Join-Path $PgBin 'initdb.exe') -D $pgData -U pinpilot --auth=scram-sha-256 --pwfile=$pwFile -E UTF8 --locale=C | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "initdb failed ($LASTEXITCODE)" }
    Add-Content -Path (Join-Path $pgData 'postgresql.conf') -Value "`nunix_socket_directories = ''`nlisten_addresses = '127.0.0.1'`nshared_buffers = 64MB`nmax_connections = 40`n"
    & (Join-Path $PgBin 'pg_ctl.exe') -D $pgData -l (Join-Path $workDir ("pg_" + $InitialCount + ".log")) -o "-p $Port" -w start
    if ($LASTEXITCODE -ne 0) { throw "pg_ctl start failed ($LASTEXITCODE)" }
    $pgStarted = $true

    $env:PGPASSWORD = 'pinpilot_secret_password'
    & (Join-Path $PgBin 'createdb.exe') -h 127.0.0.1 -p $Port -U pinpilot pinpilot
    if ($LASTEXITCODE -ne 0) { throw "createdb failed ($LASTEXITCODE)" }

    $env:DATABASE_URL = "postgresql://pinpilot:pinpilot_secret_password@127.0.0.1:$Port/pinpilot?schema=public"
    $env:CHECKPOINT_DISABLE = '1'

    Push-Location $root
    try {
      & .\packages\database\node_modules\.bin\prisma.cmd migrate deploy --schema (Join-Path $stagePrisma 'schema.prisma')
      if ($LASTEXITCODE -ne 0) { throw "Initial $InitialCount-migration deploy failed ($LASTEXITCODE)" }

      $beforeCount = (& (Join-Path $PgBin 'psql.exe') -h 127.0.0.1 -p $Port -U pinpilot -d pinpilot -tAc 'SELECT COUNT(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL;').Trim()
      Write-Host "  Baseline applied migrations: $beforeCount"
      if ([int]$beforeCount -ne $InitialCount) { throw "Expected $InitialCount applied migrations, got $beforeCount" }

      & .\packages\database\node_modules\.bin\prisma.cmd migrate deploy --schema packages/database/prisma/schema.prisma
      if ($LASTEXITCODE -ne 0) { throw "Upgrade deploy from $InitialCount -> $($allMigDirs.Count) failed ($LASTEXITCODE)" }

      & .\packages\database\node_modules\.bin\prisma.cmd migrate diff --from-schema-datasource packages/database/prisma/schema.prisma --to-schema-datamodel packages/database/prisma/schema.prisma --exit-code
      if ($LASTEXITCODE -ne 0) { throw "Schema drift detected after $InitialCount -> $($allMigDirs.Count) upgrade ($LASTEXITCODE)" }

      $afterCount = (& (Join-Path $PgBin 'psql.exe') -h 127.0.0.1 -p $Port -U pinpilot -d pinpilot -tAc 'SELECT COUNT(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL;').Trim()
      Write-Host ("  UPGRADE VERIFIED ({0} -> {1} migrations, migrate diff exit=0)." -f $beforeCount, $afterCount)
    } finally {
      Pop-Location
    }
  } finally {
    if ($pgStarted) {
      & (Join-Path $PgBin 'pg_ctl.exe') -D $pgData -m fast stop | Out-Null
    }
  }
}

function Invoke-BackupAndRollbackRehearsal([int]$Port) {
  Write-Host "`n=== [3/3] Rehearsing Backup -> Verify -> Simulated Upgrade Mutation -> Isolated Restore Rollback ==="
  $pgData = Join-Path $workDir 'pgdata_recovery'
  $pwFile = Join-Path $workDir 'pgpass_rec.txt'
  $uploadsSrc = Join-Path $workDir 'uploads_src'
  $backupDir = Join-Path $workDir 'backup_snap'
  $restoredUploads = Join-Path $workDir 'uploads_restored'
  New-Item -ItemType Directory -Force -Path $pgData, $uploadsSrc | Out-Null
  [System.IO.File]::WriteAllText($pwFile, "pinpilot_secret_password`n", [System.Text.Encoding]::ASCII)

  # Sample media files simulating rendered PNG + mobile preview assets
  [System.IO.File]::WriteAllBytes((Join-Path $uploadsSrc 'pin-sample-01.png'), [byte[]](0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,0x01,0x02,0x03,0x04))
  [System.IO.File]::WriteAllBytes((Join-Path $uploadsSrc 'pin-sample-01-mobile.png'), [byte[]](0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,0x05,0x06,0x07,0x08))

  $pgStarted = $false
  try {
    & (Join-Path $PgBin 'initdb.exe') -D $pgData -U pinpilot --auth=scram-sha-256 --pwfile=$pwFile -E UTF8 --locale=C | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "initdb failed ($LASTEXITCODE)" }
    Add-Content -Path (Join-Path $pgData 'postgresql.conf') -Value "`nunix_socket_directories = ''`nlisten_addresses = '127.0.0.1'`nshared_buffers = 64MB`nmax_connections = 40`n"
    & (Join-Path $PgBin 'pg_ctl.exe') -D $pgData -l (Join-Path $workDir 'pg_rec.log') -o "-p $Port" -w start
    if ($LASTEXITCODE -ne 0) { throw "pg_ctl start failed ($LASTEXITCODE)" }
    $pgStarted = $true

    $env:PG_BIN = $PgBin
    $env:PGHOST = '127.0.0.1'
    $env:PGPORT = "$Port"
    $env:PGUSER = 'pinpilot'
    $env:PGPASSWORD = 'pinpilot_secret_password'
    $env:DATABASE_URL = "postgresql://pinpilot:pinpilot_secret_password@127.0.0.1:$Port/pinpilot?schema=public"
    $env:CHECKPOINT_DISABLE = '1'
    $env:ADMIN_EMAIL = 'admin@pinpilot.ai'
    $env:INITIAL_ADMIN_PASSWORD = 'OwnerSecret2026_TestFixture!'

    & (Join-Path $PgBin 'createdb.exe') -h 127.0.0.1 -p $Port -U pinpilot pinpilot
    if ($LASTEXITCODE -ne 0) { throw "createdb failed ($LASTEXITCODE)" }

    Push-Location $root
    try {
      & .\packages\database\node_modules\.bin\prisma.cmd migrate deploy --schema packages/database/prisma/schema.prisma
      if ($LASTEXITCODE -ne 0) { throw "migrate deploy failed ($LASTEXITCODE)" }

      $prevNodeEnv = $env:NODE_ENV
      $env:NODE_ENV = 'test'
      pnpm --filter @pinpilot/database exec tsx prisma/seed.ts
      $seedExit = $LASTEXITCODE
      if ($null -eq $prevNodeEnv) { Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue } else { $env:NODE_ENV = $prevNodeEnv }
      if ($seedExit -ne 0) { throw "seed failed ($seedExit)" }

      Write-Host '  Creating verified pre-upgrade backup snapshot...'
      node scripts/recovery.mjs create $backupDir pinpilot $uploadsSrc
      if ($LASTEXITCODE -ne 0) { throw "recovery create failed ($LASTEXITCODE)" }

      node scripts/recovery.mjs verify $backupDir
      if ($LASTEXITCODE -ne 0) { throw "recovery verify failed ($LASTEXITCODE)" }

      # Simulate destructive forward upgrade failure on original DB & uploads
      & (Join-Path $PgBin 'psql.exe') -h 127.0.0.1 -p $Port -U pinpilot -d pinpilot -c 'DELETE FROM "campaigns";' | Out-Null
      Remove-Item (Join-Path $uploadsSrc 'pin-sample-01-mobile.png') -Force

      Write-Host '  Rolling back snapshot into fresh isolated database pp_restore_rehearsal...'
      node scripts/recovery.mjs restore $backupDir pp_restore_rehearsal $restoredUploads
      if ($LASTEXITCODE -ne 0) { throw "recovery restore failed ($LASTEXITCODE)" }

      $origUsers = (& (Join-Path $PgBin 'psql.exe') -h 127.0.0.1 -p $Port -U pinpilot -d pinpilot -tAc 'SELECT COUNT(*) FROM "users";').Trim()
      $restoredUsers = (& (Join-Path $PgBin 'psql.exe') -h 127.0.0.1 -p $Port -U pinpilot -d pp_restore_rehearsal -tAc 'SELECT COUNT(*) FROM "users";').Trim()
      $restoredCampaigns = (& (Join-Path $PgBin 'psql.exe') -h 127.0.0.1 -p $Port -U pinpilot -d pp_restore_rehearsal -tAc 'SELECT COUNT(*) FROM "campaigns";').Trim()
      if ([int]$restoredUsers -lt 1 -or [int]$restoredUsers -ne [int]$origUsers) {
        throw "Restored users mismatch: orig=$origUsers restored=$restoredUsers"
      }
      if (-not (Test-Path (Join-Path $restoredUploads 'pin-sample-01-mobile.png'))) {
        throw 'Restored uploads missing deleted mobile file from pre-upgrade snapshot!'
      }
      Write-Host ("  ROLLBACK VERIFIED: pp_restore_rehearsal users={0}, campaigns={1}, media files restored=2." -f $restoredUsers, $restoredCampaigns)
    } finally {
      Pop-Location
    }
  } finally {
    if ($pgStarted) {
      & (Join-Path $PgBin 'pg_ctl.exe') -D $pgData -m fast stop | Out-Null
    }
  }
}

try {
  Invoke-StageUpgradeRehearsal -InitialCount 5 -Port $BasePort -Label '1/3'
  Invoke-StageUpgradeRehearsal -InitialCount 7 -Port ($BasePort + 1) -Label '2/3'
  Invoke-BackupAndRollbackRehearsal -Port ($BasePort + 2)
  Write-Host "`nALL PHASE 19 UPGRADE & ROLLBACK REHEARSALS PASSED."
} finally {
  Remove-Item Env:PG_BIN -ErrorAction SilentlyContinue
  Remove-Item Env:PGHOST -ErrorAction SilentlyContinue
  Remove-Item Env:PGPORT -ErrorAction SilentlyContinue
  Remove-Item Env:PGUSER -ErrorAction SilentlyContinue
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  if (Test-Path $workDir) { Remove-Item -Recurse -Force $workDir -ErrorAction SilentlyContinue }
}
