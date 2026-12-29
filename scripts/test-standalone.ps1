param(
  [string]$ZipPath = ''
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $ZipPath) { $ZipPath = Join-Path $root 'PinPilot_Standalone.zip' }

$testParent = Join-Path $env:TEMP 'Pin Pilot Clean Test'
$testRoot = Join-Path $testParent 'App Folder'
if (Test-Path $testParent) { Remove-Item -Recurse -Force $testParent }
New-Item -ItemType Directory -Force -Path $testRoot | Out-Null

Write-Host "[1/6] Extracting PinPilot_Standalone.zip into path WITH spaces: $testRoot"
& tar.exe -xf $ZipPath -C $testRoot
if ($LASTEXITCODE -ne 0) { throw "tar extract failed ($LASTEXITCODE)" }

function Start-StandaloneProcess([string]$WorkingDir) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = 'cmd.exe'
  $psi.Arguments = '/c START_STANDALONE.bat'
  $psi.WorkingDirectory = $WorkingDir
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.EnvironmentVariables['PATH'] = 'C:\Windows\System32;C:\Windows;C:\Windows\System32\Wbem'
  $psi.EnvironmentVariables['Path'] = 'C:\Windows\System32;C:\Windows;C:\Windows\System32\Wbem'
  $psi.EnvironmentVariables['PINPILOT_NO_BROWSER'] = '1'
  $psi.EnvironmentVariables.Remove('NODE_OPTIONS') | Out-Null
  $psi.EnvironmentVariables.Remove('PYTHON') | Out-Null
  return [System.Diagnostics.Process]::Start($psi)
}

function Wait-StandaloneReady($Proc) {
  for ($i = 0; $i -lt 90; $i++) {
    if ($Proc.HasExited) {
      $out = $Proc.StandardOutput.ReadToEnd()
      $err = $Proc.StandardError.ReadToEnd()
      throw "Launcher exited early ($($Proc.ExitCode)):`n$out`n$err"
    }
    try {
      $h = Invoke-RestMethod 'http://127.0.0.1:4000/api/v1/health/ready' -TimeoutSec 2
      $w = Invoke-WebRequest 'http://127.0.0.1:3000/login' -UseBasicParsing -TimeoutSec 2
      if ($h.database -eq 'connected' -and $h.redis -eq 'connected' -and $w.StatusCode -eq 200) {
        Write-Host ("  READY in {0}s -> db={1}, redis={2}, web={3}" -f ($i + 1), $h.database, $h.redis, $w.StatusCode)
        return $true
      }
    } catch {}
    Start-Sleep -Seconds 1
  }
  throw 'Timed out waiting for Standalone services'
}

function Stop-And-Verify-Ports([string]$WorkingDir, $Proc) {
  if (Test-Path (Join-Path $WorkingDir 'STOP_STANDALONE.bat')) {
    & cmd.exe /c "`"$WorkingDir\STOP_STANDALONE.bat`"" | Out-Null
  }
  if ($Proc -and !$Proc.HasExited) {
    Stop-Process -Id $Proc.Id -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Seconds 2
  $leftover = Get-NetTCPConnection -LocalPort 3000,4000,5433,6380 -State Listen -ErrorAction SilentlyContinue
  if ($leftover) {
    throw "Ports still listening after STOP_STANDALONE: $($leftover.LocalPort -join ',')"
  }
  Write-Host "  CLEAN STOP: All ports (3000, 4000, 5433, 6380) closed cleanly."
}

$proc1 = $null
$proc2 = $null
try {
  Write-Host "[2/6] FIRST LAUNCH with ZERO Node/Python/Docker on PATH..."
  $proc1 = Start-StandaloneProcess $testRoot
  Wait-StandaloneReady $proc1 | Out-Null

  $credFile = Join-Path $testRoot 'data\logs\initial-credentials.txt'
  if (-not (Test-Path $credFile)) { throw 'Missing initial-credentials.txt on first launch!' }

  Write-Host "[3/6] Running first-run E2E smoke test (login, brand-kit, preview-render, batch generate, analytics, dry-run)..."
  Push-Location $testRoot
  try {
    & (Join-Path $testRoot 'runtime\node\node.exe') -e @"
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const envRaw = fs.readFileSync(path.join(process.cwd(), '.env'), 'utf8');
  const envEmail = (envRaw.match(/^ADMIN_EMAIL=(.+)$/m)?.[1] || 'owner@pinpilot.local').trim();
  const envPass = (envRaw.match(/^INITIAL_ADMIN_PASSWORD=(.+)$/m)?.[1] || '').trim();
  if (!envPass || envPass === 'AUTO_GENERATE' || envPass.length < 16) {
    throw new Error('Expected generated machine-local INITIAL_ADMIN_PASSWORD, got: ' + envPass);
  }
  const base = 'http://127.0.0.1:3000/api/v1';
  const loginRes = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: envEmail, password: envPass }),
  });
  if (!loginRes.ok) throw new Error('Login failed: ' + loginRes.status);
  const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
  if (!cookie) throw new Error('No session cookie returned');
  const h = { Cookie: cookie, 'Content-Type': 'application/json' };

  const nicheRes = await fetch(base + '/niches', {
    method: 'POST',
    headers: h,
    body: JSON.stringify({
      name: 'Clean Release Niche',
      description: 'Organic container gardening',
      targetCountry: 'US',
      language: 'en',
      keywordSeeds: ['balcony garden', 'terracotta herbs'],
    }),
  });
  if (!nicheRes.ok) throw new Error('Niche create failed: ' + nicheRes.status);
  const niche = await nicheRes.json();

  const siteRes = await fetch(base + '/websites', {
    method: 'POST',
    headers: h,
    body: JSON.stringify({
      name: 'Clean Release Site',
      baseUrl: 'https://clean-release.example',
      platform: 'WORDPRESS',
    }),
  });
  if (!siteRes.ok) throw new Error('Website create failed: ' + siteRes.status);
  const site = await siteRes.json();

  const bkRes = await fetch(base + '/websites/' + site.id + '/brand-kit', {
    method: 'PATCH',
    headers: h,
    body: JSON.stringify({
      primaryColor: '#234930',
      accentColor: '#D97706',
      preferredLayouts: ['editorial-cover', 'gallery-print'],
    }),
  });
  if (!bkRes.ok) throw new Error('Brand kit PATCH failed: ' + bkRes.status + ' ' + await bkRes.text());

  const campRes = await fetch(base + '/campaigns', {
    method: 'POST',
    headers: h,
    body: JSON.stringify({
      name: 'Clean Release Campaign',
      websiteId: site.id,
      nicheId: niche.id,
      destinationUrl: 'https://clean-release.example/guide',
      topicBrief: 'Standalone Verification',
      dailyPinBudget: 5,
      isActive: true,
    }),
  });
  if (!campRes.ok) throw new Error('Campaign create failed: ' + campRes.status);
  const camp = await campRes.json();

  const genRes = await fetch(base + '/campaigns/' + camp.id + '/generate', {
    method: 'POST',
    headers: h,
    body: JSON.stringify({ count: 3, provider: 'auto', concurrency: 2 }),
  });
  if (!genRes.ok) throw new Error('Batch generate failed: ' + genRes.status);
  const gen = await genRes.json();

  for (let i = 0; i < 60; i++) {
    const bCheck = await (await fetch(base + '/campaigns/' + camp.id + '/batches/' + gen.batchId, { headers: h })).json();
    if (['COMPLETED', 'PARTIALLY_FAILED', 'FAILED'].includes(bCheck.status)) {
      if (bCheck.status !== 'COMPLETED') {
        const wLog = fs.existsSync(path.join(process.cwd(), 'data', 'logs', 'worker.log'))
          ? fs.readFileSync(path.join(process.cwd(), 'data', 'logs', 'worker.log'), 'utf8').split(/\r?\n/).slice(-25).join('\n')
          : '(no worker.log)';
        throw new Error('Batch failed: ' + JSON.stringify(bCheck) + '\n--- worker.log ---\n' + wLog);
      }
      break;
    }
    await new Promise(r => setTimeout(r, 400));
  }

  const st = await (await fetch(base + '/creatives?batchId=' + gen.batchId + '&limit=10', { headers: h })).json();
  const list = st.data || [];
  if (list.length < 3 || !list[0].imageUrl) throw new Error('Expected 3 rendered creatives, got ' + list.length);

  const imgUrl = 'http://127.0.0.1:3000' + (list[0].imageUrl.startsWith('/') ? list[0].imageUrl : '/' + list[0].imageUrl);
  const imgRes = await fetch(imgUrl);
  if (!imgRes.ok) throw new Error('Image proxy fetch failed: ' + imgRes.status);
  const buf = await imgRes.arrayBuffer();

  const previewRes = await fetch(base + '/creatives/preview-render', {
    method: 'POST',
    headers: h,
    body: JSON.stringify({
      websiteId: site.id,
      templateId: 'gallery-print',
      headline: 'Small Balcony Herb Planter Layout',
    }),
  });
  if (!previewRes.ok) throw new Error('Preview render failed: ' + previewRes.status + ' ' + await previewRes.text());
  const preview = await previewRes.json();
  if (!preview.previewDataUrl || !preview.previewDataUrl.startsWith('data:image/png;base64,')) {
    throw new Error('Expected valid PNG previewDataUrl');
  }

  const analyticsRes = await fetch(base + '/analytics/overview', { headers: h });
  if (!analyticsRes.ok) throw new Error('Analytics overview failed: ' + analyticsRes.status);
  const tplRes = await fetch(base + '/analytics/templates', { headers: h });
  if (!tplRes.ok) throw new Error('Analytics templates failed: ' + tplRes.status);
  const recRes = await fetch(base + '/analytics/recommendations', { headers: h });
  if (!recRes.ok) throw new Error('Analytics recommendations failed: ' + recRes.status);
  for (const uiRoute of ['/review', '/creatives', '/analytics', '/websites']) {
    const uiRes = await fetch('http://127.0.0.1:3000' + uiRoute);
    if (!uiRes.ok) throw new Error('Web route failed ' + uiRoute + ': ' + uiRes.status);
  }

  const approveRes = await fetch(base + '/creatives/bulk-action', {
    method: 'POST',
    headers: h,
    body: JSON.stringify({ ids: [list[0].id], action: 'APPROVE' }),
  });
  if (!approveRes.ok) throw new Error('Approve failed: ' + approveRes.status);

  const futureIso = new Date(Date.now() + 2 * 3600_000).toISOString();
  const relRes = await fetch(base + '/publishing/export-pack', {
    method: 'POST',
    headers: h,
    body: JSON.stringify({
      websiteId: site.id,
      channel: 'CSV',
      boardName: 'Smoke Board',
      creativeIds: [list[0].id],
      scheduledFor: futureIso,
      intervalMinutes: 60,
    }),
  });
  if (relRes.status !== 400) {
    throw new Error('Expected HTTP 400 without public HTTPS R2_PUBLIC_URL, got: ' + relRes.status);
  }

  console.log('FIRST_LAUNCH_OK: site=' + site.id + ', creatives=' + list.length + ', pngBytes=' + buf.byteLength);
})().catch(e => { console.error(e); process.exit(1); });
"@
  } finally {
    Pop-Location
  }
  if ($LASTEXITCODE -ne 0) { throw 'First-launch smoke test failed' }

  Write-Host "[4/6] Stopping after first launch..."
  Stop-And-Verify-Ports $testRoot $proc1
  $proc1 = $null

  Write-Host "[5/6] SECOND LAUNCH (verifying upgrade-safe startup & persisted DB across restarts)..."
  $proc2 = Start-StandaloneProcess $testRoot
  Wait-StandaloneReady $proc2 | Out-Null

  Push-Location $testRoot
  try {
    & (Join-Path $testRoot 'runtime\node\node.exe') -e @"
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const envRaw = fs.readFileSync(path.join(process.cwd(), '.env'), 'utf8');
  const envEmail = (envRaw.match(/^ADMIN_EMAIL=(.+)$/m)?.[1] || 'owner@pinpilot.local').trim();
  const envPass = (envRaw.match(/^INITIAL_ADMIN_PASSWORD=(.+)$/m)?.[1] || '').trim();
  const base = 'http://127.0.0.1:3000/api/v1';
  const loginRes = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: envEmail, password: envPass }),
  });
  if (!loginRes.ok) throw new Error('Second-launch login failed: ' + loginRes.status);
  const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
  const sites = await (await fetch(base + '/websites', { headers: { Cookie: cookie } })).json();
  const persisted = (sites.data || sites || []).some((w) => w.name === 'Clean Release Site');
  if (!persisted) throw new Error('Persisted site not found after second launch!');
  console.log('SECOND_LAUNCH_OK: persisted site & credentials verified across restart.');
})().catch(e => { console.error(e); process.exit(1); });
"@
  } finally {
    Pop-Location
  }
  if ($LASTEXITCODE -ne 0) { throw 'Second-launch persistence check failed' }
} finally {
  Write-Host "[6/6] Final STOP_STANDALONE.bat & cleanup..."
  Stop-And-Verify-Ports $testRoot $proc2
  if (Test-Path $testParent) { Remove-Item -Recurse -Force $testParent -ErrorAction SilentlyContinue }
}
