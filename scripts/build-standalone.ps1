param(
  [string]$RuntimeCacheDir = '',
  [switch]$SkipSourceZip
)

$ErrorActionPreference = 'Stop'

$src = Split-Path -Parent $PSScriptRoot
$dst = Join-Path $src 'PinPilot_Standalone'
$zipPath = Join-Path $src 'PinPilot_Standalone.zip'
$sourceZipPath = Join-Path $src 'PinPilot_Source.zip'
$runtimeStage = Join-Path $env:TEMP ("pinpilot-runtime-stage-" + $PID)

try {
  $pgSourceDir = $null
  $rdSourceDir = $null

  if ($RuntimeCacheDir -and (Test-Path (Join-Path $RuntimeCacheDir 'pg_raw\pgsql\bin\postgres.exe'))) {
    $pgSourceDir = Join-Path $RuntimeCacheDir 'pg_raw\pgsql'
    $rdSourceDir = (Get-ChildItem (Join-Path $RuntimeCacheDir 'rd_raw') -Directory | Select-Object -First 1).FullName
  } elseif (Test-Path (Join-Path $dst 'runtime\postgres\bin\postgres.exe')) {
    New-Item -ItemType Directory -Force -Path $runtimeStage | Out-Null
    Copy-Item (Join-Path $dst 'runtime\postgres') (Join-Path $runtimeStage 'postgres') -Recurse -Force
    Copy-Item (Join-Path $dst 'runtime\redis') (Join-Path $runtimeStage 'redis') -Recurse -Force
    $pgSourceDir = Join-Path $runtimeStage 'postgres'
    $rdSourceDir = Join-Path $runtimeStage 'redis'
  } else {
    throw 'Portable PostgreSQL 16 and Redis 8 binaries not found. Supply -RuntimeCacheDir or preserve PinPilot_Standalone\runtime.'
  }

  Write-Host '[1/8] Cleaning target PinPilot_Standalone directory...'
  if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
  New-Item -ItemType Directory -Force -Path $dst | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $dst 'runtime\node') | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $dst 'runtime\postgres') | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $dst 'runtime\redis') | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $dst 'apps\api\public\uploads') | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $dst 'apps\worker') | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $dst 'apps\web') | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $dst 'database') | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $dst 'scripts') | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $dst 'docs') | Out-Null

  Write-Host '[2/8] Copying stripped Portable Runtime binaries (Node, PostgreSQL 16, Redis 8)...'
  $nodeExe = (Get-Command node).Source
  Copy-Item $nodeExe (Join-Path $dst 'runtime\node\node.exe') -Force

  foreach ($sub in @('bin', 'lib', 'share')) {
    & robocopy (Join-Path $pgSourceDir $sub) (Join-Path $dst "runtime\postgres\$sub") /MIR /XF *.pdb | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed for postgres $sub" }
  }

  Copy-Item (Join-Path $rdSourceDir '*') (Join-Path $dst 'runtime\redis') -Recurse -Force

  $sys32 = Join-Path $env:SystemRoot 'System32'
  foreach ($dll in @('vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll', 'msvcp140_1.dll', 'msvcp140_atomic_wait.dll')) {
    $dllPath = Join-Path $sys32 $dll
    if (Test-Path $dllPath) {
      Copy-Item $dllPath (Join-Path $dst "runtime\postgres\bin\$dll") -Force
      Copy-Item $dllPath (Join-Path $dst "runtime\node\$dll") -Force
    }
  }

  Write-Host '[3/8] Generating merged zero-symlink package.json and installing flat production node_modules...'
  $pkgScript = @'
const fs = require('fs'), path = require('path');
const src = process.argv[1], dst = process.argv[2];
const dirs = ['apps/api','apps/worker','apps/web','packages/config','packages/shared','packages/database','packages/ai','packages/analytics','packages/integrations','packages/pin-render'];
const deps = {};
for (const d of dirs) {
  const pkg = JSON.parse(fs.readFileSync(path.join(src, d, 'package.json'), 'utf8'));
  for (const [k, v] of Object.entries(pkg.dependencies || {})) {
    if (!String(v).startsWith('workspace:')) deps[k] = v;
  }
}
const outPkg = {
  name: 'pinpilot-standalone-runtime',
  version: '1.0.0',
  private: true,
  dependencies: deps
};
fs.writeFileSync(path.join(dst, 'package.json'), JSON.stringify(outPkg, null, 2));
'@
  node -e $pkgScript $src $dst
  if ($LASTEXITCODE -ne 0) { throw 'Failed generating merged package.json' }

  Push-Location $dst
  try {
    npm install --omit=dev --no-audit --no-fund --no-package-lock
    if ($LASTEXITCODE -ne 0) { throw 'npm install --omit=dev failed' }
  } finally {
    Pop-Location
  }

  Write-Host '[4/8] Copying internal @pinpilot/* packages, bundled fonts & Prisma Windows query engine...'
  $internalPkgs = @('config', 'shared', 'database', 'ai', 'analytics', 'integrations', 'pin-render')
  foreach ($name in $internalPkgs) {
    $srcPkg = Join-Path $src "packages\$name"
    $dstPkg = Join-Path $dst "node_modules\@pinpilot\$name"
    New-Item -ItemType Directory -Force -Path $dstPkg | Out-Null
    Copy-Item (Join-Path $srcPkg 'package.json') (Join-Path $dstPkg 'package.json') -Force
    if (Test-Path (Join-Path $srcPkg 'dist')) {
      & robocopy (Join-Path $srcPkg 'dist') (Join-Path $dstPkg 'dist') /MIR /XF *.map *.tsbuildinfo | Out-Null
      if ($LASTEXITCODE -ge 8) { throw "robocopy failed for @pinpilot/$name dist" }
    }
    if (Test-Path (Join-Path $srcPkg 'fonts')) {
      & robocopy (Join-Path $srcPkg 'fonts') (Join-Path $dstPkg 'fonts') /MIR | Out-Null
      if ($LASTEXITCODE -ge 8) { throw "robocopy failed for @pinpilot/$name fonts" }
    }
  }

  $srcPrismaDot = Get-ChildItem (Join-Path $src 'node_modules\.pnpm') -Filter '@prisma+client*' -Directory |
    ForEach-Object { Join-Path $_.FullName 'node_modules\.prisma' } |
    Where-Object { Test-Path $_ } |
    Select-Object -First 1
  if (-not $srcPrismaDot) { throw 'Could not locate generated .prisma client folder!' }
  & robocopy $srcPrismaDot (Join-Path $dst 'node_modules\.prisma') /MIR | Out-Null
  if ($LASTEXITCODE -ge 8) { throw 'Failed copying .prisma client' }

  Write-Host '[5/8] Exporting Prisma SQL DDL schema and compiling standalone seed.cjs...'
  Push-Location (Join-Path $src 'packages\database')
  try {
    $sqlPath = Join-Path $dst 'database\schema.sql'
    $sqlText = pnpm exec prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script
    if ($LASTEXITCODE -ne 0) { throw 'prisma migrate diff failed' }
    [System.IO.File]::WriteAllText($sqlPath, ($sqlText -join "`n"), [System.Text.UTF8Encoding]::new($false))
    $migDst = Join-Path $dst 'database\migrations'
    New-Item -ItemType Directory -Force -Path $migDst | Out-Null
    & robocopy (Join-Path $src 'packages\database\prisma\migrations') $migDst /MIR | Out-Null
    if ($LASTEXITCODE -ge 8) { throw 'Failed copying prisma migrations' }
  } finally {
    Pop-Location
  }

  $esbuildMain = (Get-ChildItem (Join-Path $src 'node_modules\.pnpm') -Filter 'esbuild*' -Directory |
    ForEach-Object { Join-Path $_.FullName 'node_modules\esbuild\lib\main.js' } |
    Where-Object { Test-Path $_ } | Select-Object -First 1) -replace '\\', '/'
  $seedSrc = (Join-Path $src 'packages\database\prisma\seed.ts') -replace '\\', '/'
  $seedOut = (Join-Path $dst 'database\seed.cjs') -replace '\\', '/'
  node -e "const esbuild = require('$esbuildMain'); esbuild.buildSync({ entryPoints: ['$seedSrc'], outfile: '$seedOut', bundle: true, platform: 'node', format: 'cjs', packages: 'external' });"
  if ($LASTEXITCODE -ne 0) { throw 'esbuild seed compilation failed' }

  Write-Host '[6/8] Copying pre-built apps (API, Worker, Web) & launcher scripts...'
  Copy-Item (Join-Path $src 'apps\api\package.json') (Join-Path $dst 'apps\api\package.json') -Force
  & robocopy (Join-Path $src 'apps\api\dist') (Join-Path $dst 'apps\api\dist') /MIR /XF *.map *.tsbuildinfo | Out-Null
  New-Item -ItemType File -Path (Join-Path $dst 'apps\api\public\uploads\.gitkeep') -Force | Out-Null

  Copy-Item (Join-Path $src 'apps\worker\package.json') (Join-Path $dst 'apps\worker\package.json') -Force
  & robocopy (Join-Path $src 'apps\worker\dist') (Join-Path $dst 'apps\worker\dist') /MIR /XF *.map *.tsbuildinfo | Out-Null

  Copy-Item (Join-Path $src 'apps\web\package.json') (Join-Path $dst 'apps\web\package.json') -Force
  Copy-Item (Join-Path $src 'apps\web\next.config.mjs') (Join-Path $dst 'apps\web\next.config.mjs') -Force
  & robocopy (Join-Path $src 'apps\web\.next') (Join-Path $dst 'apps\web\.next') /MIR /XD cache | Out-Null
  if (Test-Path (Join-Path $src 'apps\web\public')) {
    & robocopy (Join-Path $src 'apps\web\public') (Join-Path $dst 'apps\web\public') /MIR | Out-Null
  }

  New-Item -ItemType File -Path (Join-Path $dst '.pinpilot-root') -Force | Out-Null
  Copy-Item (Join-Path $src '.env.example') (Join-Path $dst '.env.example') -Force
  Copy-Item (Join-Path $src 'docs\PinPilot_User_Guide.html') (Join-Path $dst 'PinPilot_User_Guide.html') -Force
  Copy-Item (Join-Path $src 'docs\PinPilot_User_Guide.html') (Join-Path $dst 'docs\PinPilot_User_Guide.html') -Force
  Copy-Item (Join-Path $src 'scripts\standalone-launcher.mjs') (Join-Path $dst 'scripts\standalone-launcher.mjs') -Force
  Copy-Item (Join-Path $src 'scripts\standalone-stop.mjs') (Join-Path $dst 'scripts\standalone-stop.mjs') -Force

  $standaloneEnv = @'
NODE_ENV=production
PORT=4000
WEB_PORT=3000
APP_URL=http://localhost:3000
API_URL=http://127.0.0.1:4000

DATABASE_URL="postgresql://pinpilot:pinpilot_secret_password@127.0.0.1:5433/pinpilot?schema=public"
REDIS_URL="redis://127.0.0.1:6380"
REDIS_HOST=127.0.0.1
REDIS_PORT=6380

SESSION_SECRET=AUTO_GENERATE
TOKEN_ENCRYPTION_KEY=AUTO_GENERATE
ADMIN_EMAIL=owner@pinpilot.local
INITIAL_ADMIN_PASSWORD=AUTO_GENERATE

PINTEREST_APP_ID=
PINTEREST_APP_SECRET=
PINTEREST_REDIRECT_URI=http://localhost:4000/api/v1/integrations/pinterest/callback

OPENAI_API_KEY=
GEMINI_API_KEY=
DEFAULT_TEXT_PROVIDER=gemini
DEFAULT_IMAGE_PROVIDER=openai

GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:4000/api/v1/integrations/google/callback

R2_PUBLIC_URL=/uploads
PINTEREST_DRY_RUN=true
DRY_RUN_DEFAULT=true
ENABLE_AUTO_APPROVAL=false
MONTHLY_AI_BUDGET_USD=50.0
'@
  [System.IO.File]::WriteAllText((Join-Path $dst '.env'), $standaloneEnv, [System.Text.UTF8Encoding]::new($false))

  $startBat = @'
@echo off
title PinPilot AI - Zero-Install Standalone
color 0A
cd /d "%~dp0"
set "NODE_OPTIONS="
set "npm_config_python="
echo Starting PinPilot AI Zero-Install Standalone...
if not exist "runtime\node\node.exe" goto MISSING_NODE
"runtime\node\node.exe" "scripts\standalone-launcher.mjs"
set "LAUNCHER_EXIT=%errorlevel%"
if not "%LAUNCHER_EXIT%"=="0" goto LAUNCH_FAILED
if exist "data\logs\launcher-error.log" goto LAUNCH_FAILED
exit /b 0

:MISSING_NODE
echo [ERROR] Bundled runtime\node\node.exe not found!
echo Make sure you extracted the entire PinPilot_Standalone ZIP folder first (do not run inside the ZIP viewer).
pause
exit /b 1

:LAUNCH_FAILED
echo.
echo [ERROR] PinPilot Standalone stopped unexpectedly (exit code %LAUNCHER_EXIT%).
echo Check logs in: "%~dp0data\logs\"
pause
exit /b 1
'@ -replace "`r?`n", "`r`n"
  [System.IO.File]::WriteAllText((Join-Path $dst 'START_STANDALONE.bat'), $startBat, [System.Text.Encoding]::ASCII)

  $stopBat = @'
@echo off
title Stop PinPilot Standalone
cd /d "%~dp0"
if not exist "runtime\node\node.exe" exit /b 0
"runtime\node\node.exe" "scripts\standalone-stop.mjs"
"runtime\node\node.exe" -e "setTimeout(function(){},1200)"
'@ -replace "`r?`n", "`r`n"
  [System.IO.File]::WriteAllText((Join-Path $dst 'STOP_STANDALONE.bat'), $stopBat, [System.Text.Encoding]::ASCII)

  $readmeTxt = @'
================================================================================
              PINPILOT AI — TRUE ZERO-INSTALL STANDALONE EDITION
================================================================================

No Docker! No Node.js install! No PostgreSQL/Redis install!

1. HOW TO RUN ON ANY WINDOWS 10 / 11 (64-BIT) PC:
   - Extract the entire ZIP folder to any drive or folder (do NOT run inside ZIP).
   - Double-click:  START_STANDALONE.bat
   - First start takes ~5-8 seconds to initialize the built-in PostgreSQL 16 DB.
   - Your browser will automatically open http://localhost:3000/login

2. FIRST-TIME LOGIN CREDENTIALS:
   - Email   : owner@pinpilot.local
   - Password: Automatically generated on first launch (printed in the console
               and saved once in data\logs\initial-credentials.txt).

3. OPENING FROM ANOTHER PC / PHONE ON SAME NETWORK:
   - Check the "LAN Network URL" printed in the console (e.g. http://192.168.x.x:3000/login).
   - Same-origin proxy handles API and PNG images cleanly on any IP!

4. HOW TO STOP SAFELY:
   - Press Ctrl+C in the running window OR double-click STOP_STANDALONE.bat.

5. DOCUMENTATION:
   - Open PinPilot_User_Guide.html offline in your browser for full docs.
================================================================================
'@
  [System.IO.File]::WriteAllText((Join-Path $dst 'README_STANDALONE.txt'), $readmeTxt, [System.Text.UTF8Encoding]::new($false))

  $linkCount = [int](node -e "const fs=require('fs'),p=require('path'); let n=0; function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const f=p.join(d,e.name); if(e.isSymbolicLink())n++; else if(e.isDirectory())walk(f);}} walk(process.argv[1]); console.log(n);" $dst)
  Write-Host "Zero-symlink verification: LinkType count = $linkCount"
  if ($linkCount -gt 0) { throw "Unexpected symlinks found in standalone output: $linkCount" }

  Write-Host '[7/8] Creating PinPilot_Standalone.zip...'
  if (Test-Path $zipPath) { Remove-Item -Force $zipPath }
  & tar.exe -a -c -f $zipPath -C $dst .
  if ($LASTEXITCODE -ne 0) { throw "tar standalone zip failed with code $LASTEXITCODE" }
  $standaloneInfo = Get-Item $zipPath
  $standaloneHash = (Get-FileHash -Algorithm SHA256 $zipPath).Hash
  Write-Host ("  PinPilot_Standalone.zip: {0} bytes | SHA256={1}" -f $standaloneInfo.Length, $standaloneHash)

  if (-not $SkipSourceZip) {
    Write-Host '[8/8] Creating sanitized PinPilot_Source.zip (excluding .env, secrets, node_modules, owner data, builds)...'
    $srcStage = Join-Path $env:TEMP ("pinpilot-source-stage-" + $PID)
    try {
      New-Item -ItemType Directory -Force -Path $srcStage | Out-Null
      & robocopy $src $srcStage /E `
        /XD node_modules .git .next .turbo dist coverage logs backups data uploads PinPilot_Standalone PinPilot_Portable PinPilot_Offline tmp .pnpm-store `
        /XF .env .env.local .env.*.local *.zip *.log *.pid initial-credentials.txt | Out-Null
      if ($LASTEXITCODE -ge 8) { throw "robocopy source staging failed ($LASTEXITCODE)" }

      if (Test-Path $sourceZipPath) { Remove-Item -Force $sourceZipPath }
      & tar.exe -a -c -f $sourceZipPath -C $srcStage .
      if ($LASTEXITCODE -ne 0) { throw "tar source zip failed with code $LASTEXITCODE" }

      $sourceInfo = Get-Item $sourceZipPath
      $sourceHash = (Get-FileHash -Algorithm SHA256 $sourceZipPath).Hash
      Write-Host ("  PinPilot_Source.zip    : {0} bytes | SHA256={1}" -f $sourceInfo.Length, $sourceHash)
    } finally {
      if (Test-Path $srcStage) { Remove-Item -Recurse -Force $srcStage -ErrorAction SilentlyContinue }
    }
  }
} finally {
  if (Test-Path $runtimeStage) { Remove-Item -Recurse -Force $runtimeStage -ErrorAction SilentlyContinue }
}
