# Run as a child process from the repo root with powershell -NoProfile -File scripts/test-isolated.ps1
# A fresh temporary PostgreSQL cluster, generated test credentials and a queue stub.
# Never migrate, seed, reset or start the owner's database. No external provider calls.
param([string]$PgBin = (Join-Path $PSScriptRoot '..\PinPilot_Standalone\runtime\postgres\bin'))
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $root
$pg = (Resolve-Path -LiteralPath $PgBin).Path
$lab = Join-Path ([IO.Path]::GetTempPath()) ('ppcheck-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $lab | Out-Null
Write-Output "Disposable test directory $lab"
$env:PP_TEST_ROOT=$lab
$env:PP_CODE=$root
$env:PP_SCRATCH=Join-Path $lab 'testrun'
$env:PGDATA=Join-Path $lab 'fixture2'
$env:PGUSER='ppcheck'
$env:PGHOST='127.0.0.1'
$env:PGPORT=[string](Get-Random -Minimum 55000 -Maximum 60999)
$env:PGDATABASE='ppzero'
$env:PGPASSWORD=[guid]::NewGuid().ToString('N')
$env:DATABASE_URL="postgresql://ppcheck:$($env:PGPASSWORD)@127.0.0.1:$($env:PGPORT)/ppzero"
$env:RUN_REAL_REDIS_TEST='false'
$env:ASSET_SYNC_ENABLED='false'
$env:R2_UPLOAD_ENABLED='false'
$env:UPLOADS_DIR=''
$env:PUBLIC_FEED_BASE_URL=''
$env:ADMIN_EMAIL='admin@pinpilot.ai'
$env:DEFAULT_TEXT_PROVIDER='offline'
$env:MONTHLY_AI_BUDGET_USD='0'
foreach($key in @('OPENAI_API_KEY','GEMINI_API_KEY','GROQ_API_KEY','CEREBRAS_API_KEY','OPENROUTER_API_KEY','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY','PEXELS_API_KEY','PIXABAY_API_KEY','UNSPLASH_ACCESS_KEY','FREEPIK_API_KEY','FLICKR_API_KEY')) {
  [Environment]::SetEnvironmentVariable($key,$null,'Process')
}
$env:NODE_ENV='test';$env:REDIS_URL='redis://127.0.0.1:54999';$env:REDIS_PORT='54999'
$env:TOKEN_ENCRYPTION_KEY='a8'*32;$env:SESSION_SECRET=[guid]::NewGuid().ToString('N')+[guid]::NewGuid().ToString('N');$env:PINTEREST_DRY_RUN='true';$env:DRY_RUN_DEFAULT='true';$env:APP_URL='http://localhost:3000';$env:API_URL='http://localhost:4000';$env:PINTEREST_REDIRECT_URI='http://localhost:4000/api/v1/integrations/pinterest/callback';$env:PINTEREST_APP_ID='test_app_id';$env:PINTEREST_APP_SECRET='test_app_secret';$env:GOOGLE_CLIENT_ID='fixture';$env:GOOGLE_CLIENT_SECRET='fixture';$env:GOOGLE_REDIRECT_URI='http://localhost:4000/api/v1/integrations/google/callback';$env:PUBLIC_ASSET_BASE_URL='';$env:R2_PUBLIC_URL='';$env:PINTEREST_RSS_ENABLED='false'
if(!(Test-Path "$lab\testrun")){New-Item -ItemType Directory -Path "$lab\testrun"|Out-Null}

New-Item -ItemType File "$lab\testrun\.pinpilot-root" | Out-Null
New-Item -ItemType File "$lab\testrun\.env" | Out-Null
$fontParent = New-Item -ItemType Directory -Force -Path "$lab\testrun\packages\pin-render"
Copy-Item -LiteralPath "$root\packages\pin-render\fonts" -Destination $fontParent.FullName -Recurse
$pw = Join-Path $lab 'fixture-password.txt'
[IO.File]::WriteAllText($pw,$env:PGPASSWORD,[Text.Encoding]::ASCII)
try {
  & "$pg\initdb.exe" -D $env:PGDATA -U ppcheck -E UTF8 --locale=C --no-sync --auth=scram-sha-256 "--pwfile=$pw" > "$lab\init.log" 2>&1
  if ($LASTEXITCODE) { throw 'Temporary database initialization failed. Inspect init.log.' }
} finally { Remove-Item -LiteralPath $pw -ErrorAction SilentlyContinue }
& "$pg\pg_ctl.exe" -D $env:PGDATA -o "-p $env:PGPORT -h 127.0.0.1 -c max_connections=40 -c shared_buffers=32MB" -l "$lab\server.log" -w -t 20 start
if ($LASTEXITCODE) { throw 'Isolated PostgreSQL startup failed.' }
try {
  $check = & "$pg\psql.exe" -X -d postgres -Atc "SELECT current_setting('data_directory')"
  if ($LASTEXITCODE -ne 0 -or $check.Replace('/','\') -ne "$lab\fixture2") { throw 'Wrong database directory. No migration attempted.' }
$db='pptest'+(Get-Random -Maximum 999999)
$env:DATABASE_URL=$env:DATABASE_URL.Replace('ppzero',$db)
$env:PGDATABASE=$db
& "$pg\createdb.exe" $db
if($LASTEXITCODE){throw 'fixture database creation failed'}
$prisma='packages/database/node_modules/prisma/build/index.js'
$schema='packages/database/prisma/schema.prisma'
& node $prisma migrate deploy --schema $schema > "$lab\migrate-resume.log" 2>&1
if($LASTEXITCODE){throw 'migration failed'}
& node $prisma migrate diff --from-schema-datasource $schema --to-schema-datamodel $schema --exit-code
if($LASTEXITCODE){throw 'schema diff'}
$env:INITIAL_ADMIN_PASSWORD=[Guid]::NewGuid().ToString("N")
@'
const fs=require('fs'),path=require('path'),ts=require('typescript'),file=path.resolve('packages/database/prisma/seed.ts'),r=require('module').createRequire(file);
process.chdir(fs.mkdtempSync(path.join(process.env.PP_TEST_ROOT,'seed-')));fs.mkdirSync('deep');process.chdir('deep');
const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
new Function('exports','require','__dirname','__filename',js)({},r,path.dirname(file),file)
'@ | node > "$lab\seed-resume.log" 2>&1
if($LASTEXITCODE){throw 'seed failed'}

& "$root\node_modules\.bin\vitest.cmd" run --config "$PSScriptRoot\test-fixture\scratch.config.mjs" --no-file-parallelism --testTimeout=40000 --hookTimeout=40000 > "$lab\results.log" 2>&1
$code=$LASTEXITCODE
Get-Content "$lab\results.log" | Where-Object { $_ -match 'Test Files|Tests  | FAIL |AssertionError|failed\)|Duration  ' } | Select-Object -Last 18
if ($code) { throw 'One or more tests failed. Inspect results.log.' }
} finally {
  & "$pg\pg_ctl.exe" -D $env:PGDATA -m fast -w -t 20 stop
  if ($LASTEXITCODE) { Write-Warning "Check temporary PostgreSQL shutdown in $lab." }
}
