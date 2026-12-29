import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn, spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const DATA_DIR = path.join(ROOT, 'data');
const LOGS_DIR = path.join(DATA_DIR, 'logs');
const PG_DIR = path.join(ROOT, 'runtime', 'postgres');
const PG_BIN = path.join(PG_DIR, 'bin');
const PG_DATA = path.join(DATA_DIR, 'postgres');
const RD_DIR = path.join(ROOT, 'runtime', 'redis');
const RD_DATA = path.join(DATA_DIR, 'redis');
const NODE_EXE = path.join(ROOT, 'runtime', 'node', 'node.exe');
const PIDS_FILE = path.join(DATA_DIR, 'pids.json');

fs.mkdirSync(LOGS_DIR, { recursive: true });
fs.mkdirSync(PG_DATA, { recursive: true });
fs.mkdirSync(RD_DATA, { recursive: true });

function loadEnvFile() {
  const envPath = path.join(ROOT, '.env');
  const parsed = {};
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq > 0) {
        const k = line.slice(0, eq).trim();
        let v = line.slice(eq + 1).trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
          v = v.slice(1, -1);
        }
        parsed[k] = v;
        if (!process.env[k]) process.env[k] = v;
      }
    }
  }
  return parsed;
}

loadEnvFile();

function ensureMachineLocalSecrets() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  let content = fs.readFileSync(envPath, 'utf8');
  let changed = false;

  for (const key of ['SESSION_SECRET', 'TOKEN_ENCRYPTION_KEY']) {
    const val = (process.env[key] || '').trim();
    const needsGen =
      !val ||
      val === 'AUTO_GENERATE' ||
      val.startsWith('pinpilot_standalone_session_secret_') ||
      val === '7f4b9c2e108d63a5f2b48190d3c67ea15b804d2f91e63a70c5d8b2f1490a3e6d';
    if (needsGen) {
      const fresh = crypto.randomBytes(32).toString('hex');
      process.env[key] = fresh;
      const re = new RegExp(`^${key}=.*$`, 'm');
      if (re.test(content)) {
        content = content.replace(re, `${key}=${fresh}`);
      } else {
        content = content.trimEnd() + `\n${key}=${fresh}\n`;
      }
      changed = true;
    }
  }

  const adminPass = (process.env.INITIAL_ADMIN_PASSWORD || '').trim();
  if (!adminPass || adminPass === 'AUTO_GENERATE' || adminPass.length < 16) {
    const freshPass = 'PinPilot_' + crypto.randomBytes(12).toString('base64url');
    process.env.INITIAL_ADMIN_PASSWORD = freshPass;
    const re = /^INITIAL_ADMIN_PASSWORD=.*$/m;
    if (re.test(content)) {
      content = content.replace(re, `INITIAL_ADMIN_PASSWORD=${freshPass}`);
    } else {
      content = content.trimEnd() + `\nINITIAL_ADMIN_PASSWORD=${freshPass}\n`;
    }
    changed = true;
  }

  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_EMAIL.trim()) {
    process.env.ADMIN_EMAIL = 'owner@pinpilot.local';
  }

  if (changed) {
    fs.writeFileSync(envPath, content, 'utf8');
    childEnv.SESSION_SECRET = process.env.SESSION_SECRET;
    childEnv.TOKEN_ENCRYPTION_KEY = process.env.TOKEN_ENCRYPTION_KEY;
    childEnv.INITIAL_ADMIN_PASSWORD = process.env.INITIAL_ADMIN_PASSWORD;
    childEnv.ADMIN_EMAIL = process.env.ADMIN_EMAIL;
  }
}

const PG_PORT = (() => {
  try {
    return parseInt(new URL(process.env.DATABASE_URL).port || '5433', 10);
  } catch {
    return 5433;
  }
})();

const REDIS_PORT = (() => {
  try {
    return parseInt(new URL(process.env.REDIS_URL).port || '6380', 10);
  } catch {
    return 6380;
  }
})();

const API_PORT = parseInt(process.env.PORT || '4000', 10);
const WEB_PORT = parseInt(process.env.WEB_PORT || '3000', 10);

const SYSTEM_WIN_DIR = process.env.SystemRoot || 'C:\\Windows';
const ISOLATED_PATH = [
  PG_BIN,
  RD_DIR,
  path.dirname(NODE_EXE),
  path.join(SYSTEM_WIN_DIR, 'System32'),
  SYSTEM_WIN_DIR,
].join(';');

const childEnv = {
  ...process.env,
  PATH: ISOLATED_PATH,
  Path: ISOLATED_PATH,
  NODE_ENV: 'production',
  NODE_OPTIONS: '',
  PINPILOT_ROOT: ROOT,
  UPLOADS_DIR: path.join(ROOT, 'apps', 'api', 'public', 'uploads'),
  PORT: String(API_PORT),
  WEB_PORT: String(WEB_PORT),
  API_URL: `http://127.0.0.1:${API_PORT}`,
  APP_URL: process.env.APP_URL || `http://localhost:${WEB_PORT}`,
  DATABASE_URL:
    process.env.DATABASE_URL ||
    `postgresql://pinpilot:pinpilot_secret_password@127.0.0.1:${PG_PORT}/pinpilot?schema=public`,
  REDIS_URL: process.env.REDIS_URL || `redis://127.0.0.1:${REDIS_PORT}`,
  REDIS_HOST: '127.0.0.1',
  REDIS_PORT: String(REDIS_PORT),
  PGPASSWORD: 'pinpilot_secret_password',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host });
    sock.setTimeout(800);
    sock.once('connect', () => {
      sock.destroy();
      resolve(true);
    });
    sock.once('error', () => {
      sock.destroy();
      resolve(false);
    });
    sock.once('timeout', () => {
      sock.destroy();
      resolve(false);
    });
  });
}

async function waitForPort(port, label, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isPortOpen(port)) return;
    await sleep(300);
  }
  throw new Error(`${label} did not listen on 127.0.0.1:${port} within ${timeoutMs}ms`);
}

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const info of nets[name] || []) {
      if (info.family === 'IPv4' && !info.internal) return info.address;
    }
  }
  return null;
}

function savePids(pids) {
  fs.writeFileSync(PIDS_FILE, JSON.stringify(pids, null, 2));
}

function spawnLogged(name, cmd, args, cwd, logFile) {
  const outFd = fs.openSync(logFile, 'w');
  const child = spawn(cmd, args, {
    cwd,
    env: childEnv,
    stdio: ['ignore', outFd, outFd],
    windowsHide: true,
  });
  child.on('exit', (code) => {
    if (!shuttingDown && code !== 0) {
      console.error(`[Standalone] Service '${name}' exited unexpectedly with code ${code}. Check ${logFile}`);
    }
  });
  return child;
}

let shuttingDown = false;
let redisProc = null;
let apiProc = null;
let workerProc = null;
let webProc = null;
let pgStarted = false;

function killPidTree(pid) {
  if (!pid) return;
  try {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } catch {}
}

async function shutdown(reason = 'exit', exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[Standalone] Shutting down PinPilot services (${reason})...`);

  for (const p of [webProc, workerProc, apiProc, redisProc]) {
    if (p && p.pid && p.exitCode === null) {
      killPidTree(p.pid);
    }
  }

  if (pgStarted && fs.existsSync(path.join(PG_DATA, 'postmaster.pid'))) {
    try {
      execFileSync(path.join(PG_BIN, 'pg_ctl.exe'), ['-D', PG_DATA, '-m', 'fast', 'stop'], {
        env: childEnv,
        stdio: 'ignore',
        windowsHide: true,
      });
    } catch {}
  }

  if (fs.existsSync(PIDS_FILE)) {
    try {
      fs.unlinkSync(PIDS_FILE);
    } catch {}
  }
  console.log('[Standalone] All services stopped cleanly.');
  process.exit(exitCode);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGHUP', () => shutdown('SIGHUP'));

async function main() {
  try { fs.unlinkSync(path.join(LOGS_DIR, 'launcher-error.log')); } catch {}
  console.log('================================================================');
  console.log('        PINPILOT AI — ZERO-INSTALL STANDALONE ENGINE');
  console.log('================================================================');
  ensureMachineLocalSecrets();

  if (fs.existsSync(PIDS_FILE)) {
    try {
      const old = JSON.parse(fs.readFileSync(PIDS_FILE, 'utf8'));
      for (const k of ['webPid', 'workerPid', 'apiPid', 'redisPid']) {
        if (old[k]) killPidTree(old[k]);
      }
      if (old.pgData && fs.existsSync(path.join(old.pgData, 'postmaster.pid'))) {
        spawnSync(path.join(PG_BIN, 'pg_ctl.exe'), ['-D', old.pgData, '-m', 'fast', 'stop'], {
          stdio: 'ignore',
          windowsHide: true,
        });
      }
    } catch {}
  }

  for (const [port, label] of [
    [PG_PORT, 'PostgreSQL'],
    [REDIS_PORT, 'Redis'],
    [API_PORT, 'PinPilot API'],
    [WEB_PORT, 'PinPilot Web'],
  ]) {
    if (await isPortOpen(port)) {
      throw new Error(
        `Port ${port} (${label}) is already in use by another program. Stop that program or update ports in .env.`,
      );
    }
  }

  const pgVersionFile = path.join(PG_DATA, 'PG_VERSION');
  if (!fs.existsSync(pgVersionFile)) {
    console.log('[1/5] First-time setup: initializing portable PostgreSQL 16 database...');
    const pwFile = path.join(DATA_DIR, 'pgpass.tmp');
    fs.writeFileSync(pwFile, 'pinpilot_secret_password\n', 'ascii');
    try {
      execFileSync(
        path.join(PG_BIN, 'initdb.exe'),
        ['-D', PG_DATA, '-U', 'pinpilot', '--auth=scram-sha-256', `--pwfile=${pwFile}`, '-E', 'UTF8', '--locale=C'],
        { env: childEnv, stdio: 'pipe', windowsHide: true },
      );
    } finally {
      try {
        fs.unlinkSync(pwFile);
      } catch {}
    }

    const pgConf = [
      '',
      '# PinPilot Standalone low-RAM portable settings',
      "unix_socket_directories = ''",
      "listen_addresses = '127.0.0.1'",
      `port = ${PG_PORT}`,
      'shared_buffers = 64MB',
      'max_connections = 40',
      '',
    ].join('\n');
    fs.appendFileSync(path.join(PG_DATA, 'postgresql.conf'), pgConf, 'utf8');
  } else {
    const pidFile = path.join(PG_DATA, 'postmaster.pid');
    if (fs.existsSync(pidFile) && !(await isPortOpen(PG_PORT))) {
      try {
        const firstLine = fs.readFileSync(pidFile, 'utf8').split(/\r?\n/)[0]?.trim();
        const stalePid = firstLine ? parseInt(firstLine, 10) : NaN;
        if (stalePid && stalePid > 0) {
          const alive = spawnSync('tasklist', ['/FI', `PID eq ${stalePid}`], { encoding: 'utf8', windowsHide: true });
          if (!String(alive.stdout || '').includes(String(stalePid))) {
            fs.unlinkSync(pidFile);
          }
        }
      } catch {}
    }
  }

  console.log(`[1/5] Starting Portable PostgreSQL 16 on 127.0.0.1:${PG_PORT}...`);
  try {
    execFileSync(
      path.join(PG_BIN, 'pg_ctl.exe'),
      ['-D', PG_DATA, '-l', path.join(LOGS_DIR, 'postgres.log'), '-o', `-p ${PG_PORT}`, '-t', '90', '-w', 'start'],
      { env: childEnv, stdio: 'ignore', windowsHide: true },
    );
  } catch (pgErr) {
    const pgLogPath = path.join(LOGS_DIR, 'postgres.log');
    const pgLogTail = fs.existsSync(pgLogPath) ? fs.readFileSync(pgLogPath, 'utf8').trim().split(/\r?\n/).slice(-10).join(' | ') : '';
    throw new Error(`PostgreSQL failed to start (${pgErr.message}). ${pgLogTail}`);
  }
  pgStarted = true;

  console.log(`[2/5] Starting Portable Redis 8 on 127.0.0.1:${REDIS_PORT}...`);
  redisProc = spawnLogged(
    'redis',
    path.join(RD_DIR, 'redis-server.exe'),
    [
      '--bind',
      '127.0.0.1',
      '--port',
      String(REDIS_PORT),
      '--dir',
      '.',
      '--save',
      '60',
      '1',
      '--maxmemory',
      '128mb',
      '--maxmemory-policy',
      'noeviction',
    ],
    RD_DATA,
    path.join(LOGS_DIR, 'redis.log'),
  );
  await waitForPort(REDIS_PORT, 'Redis');

  const dbExistsRes = execFileSync(
    path.join(PG_BIN, 'psql.exe'),
    ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'pinpilot', '-d', 'postgres', '-tAc', "SELECT 1 FROM pg_database WHERE datname='pinpilot'"],
    { env: childEnv, encoding: 'utf8', windowsHide: true },
  ).trim();

  if (dbExistsRes !== '1') {
    console.log('[3/5] Creating PostgreSQL tables (39 models) & seeding starter account...');
    execFileSync(
      path.join(PG_BIN, 'createdb.exe'),
      ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'pinpilot', 'pinpilot'],
      { env: childEnv, stdio: 'pipe', windowsHide: true },
    );
    execFileSync(
      path.join(PG_BIN, 'psql.exe'),
      [
        '-h',
        '127.0.0.1',
        '-p',
        String(PG_PORT),
        '-U',
        'pinpilot',
        '-d',
        'pinpilot',
        '-v',
        'ON_ERROR_STOP=1',
        '-f',
        path.join(ROOT, 'database', 'schema.sql'),
      ],
      { env: childEnv, stdio: 'pipe', windowsHide: true },
    );
    execFileSync(NODE_EXE, [path.join(ROOT, 'database', 'seed.cjs')], {
      cwd: ROOT,
      env: childEnv,
      stdio: 'inherit',
      windowsHide: true,
    });
    fs.writeFileSync(
      path.join(LOGS_DIR, 'initial-credentials.txt'),
      `Email: ${childEnv.ADMIN_EMAIL || 'owner@pinpilot.local'}\nPassword: ${childEnv.INITIAL_ADMIN_PASSWORD}\n`,
      'utf8',
    );
    const migRoot = path.join(ROOT, 'database', 'migrations');
    execFileSync(
      path.join(PG_BIN, 'psql.exe'),
      [
        '-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'pinpilot', '-d', 'pinpilot',
        '-c', 'CREATE TABLE IF NOT EXISTS "_standalone_migrations" ("name" TEXT PRIMARY KEY, "applied_at" TIMESTAMPTZ NOT NULL DEFAULT NOW());',
      ],
      { env: childEnv, stdio: 'pipe', windowsHide: true },
    );
    if (fs.existsSync(migRoot)) {
      const dirs = fs.readdirSync(migRoot, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
      for (const name of dirs) {
        execFileSync(
          path.join(PG_BIN, 'psql.exe'),
          ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'pinpilot', '-d', 'pinpilot', '-c', `INSERT INTO "_standalone_migrations" ("name") VALUES ('${name}') ON CONFLICT DO NOTHING;`],
          { env: childEnv, stdio: 'pipe', windowsHide: true },
        );
      }
    }
  } else {
    execFileSync(
      path.join(PG_BIN, 'psql.exe'),
      [
        '-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'pinpilot', '-d', 'pinpilot',
        '-c', 'CREATE TABLE IF NOT EXISTS "_standalone_migrations" ("name" TEXT PRIMARY KEY, "applied_at" TIMESTAMPTZ NOT NULL DEFAULT NOW());',
      ],
      { env: childEnv, stdio: 'pipe', windowsHide: true },
    );
    const migRoot = path.join(ROOT, 'database', 'migrations');
    if (fs.existsSync(migRoot)) {
      const appliedRaw = execFileSync(
        path.join(PG_BIN, 'psql.exe'),
        ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'pinpilot', '-d', 'pinpilot', '-tAc', 'SELECT name FROM "_standalone_migrations";'],
        { env: childEnv, encoding: 'utf8', windowsHide: true },
      );
      const applied = new Set(appliedRaw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
      const dirs = fs.readdirSync(migRoot, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
      for (const name of dirs) {
        if (applied.has(name)) continue;
        const sqlFile = path.join(migRoot, name, 'migration.sql');
        if (!fs.existsSync(sqlFile)) continue;
        try {
          execFileSync(
            path.join(PG_BIN, 'psql.exe'),
            ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'pinpilot', '-d', 'pinpilot', '-v', 'ON_ERROR_STOP=1', '-f', sqlFile],
            { env: childEnv, stdio: 'pipe', windowsHide: true },
          );
        } catch (migErr) {
          if (applied.size > 0) throw migErr;
        }
        execFileSync(
          path.join(PG_BIN, 'psql.exe'),
          ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'pinpilot', '-d', 'pinpilot', '-c', `INSERT INTO "_standalone_migrations" ("name") VALUES ('${name}') ON CONFLICT DO NOTHING;`],
          { env: childEnv, stdio: 'pipe', windowsHide: true },
        );
      }
    }
    console.log('[3/5] Database ready.');
  }

  console.log(`[4/5] Launching API (${API_PORT}), Background Worker, and Web Dashboard (${WEB_PORT})...`);
  apiProc = spawnLogged(
    'api',
    NODE_EXE,
    [path.join(ROOT, 'apps', 'api', 'dist', 'main.js')],
    path.join(ROOT, 'apps', 'api'),
    path.join(LOGS_DIR, 'api.log'),
  );

  workerProc = spawnLogged(
    'worker',
    NODE_EXE,
    [path.join(ROOT, 'apps', 'worker', 'dist', 'index.js')],
    path.join(ROOT, 'apps', 'worker'),
    path.join(LOGS_DIR, 'worker.log'),
  );

  webProc = spawnLogged(
    'web',
    NODE_EXE,
    [path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-p', String(WEB_PORT), '-H', '0.0.0.0'],
    path.join(ROOT, 'apps', 'web'),
    path.join(LOGS_DIR, 'web.log'),
  );

  savePids({
    pgData: PG_DATA,
    redisPid: redisProc.pid,
    apiPid: apiProc.pid,
    workerPid: workerProc.pid,
    webPid: webProc.pid,
  });

  console.log('[5/5] Verifying live API & Web readiness...');
  const readyDeadline = Date.now() + 90000;
  let readyOk = false;
  while (Date.now() < readyDeadline) {
    if (workerProc && workerProc.exitCode !== null) {
      throw new Error(`Background worker exited unexpectedly with code ${workerProc.exitCode}. Check ${LOGS_DIR}`);
    }
    try {
      const [apiRes, webRes] = await Promise.all([
        fetch(`http://127.0.0.1:${API_PORT}/api/v1/health/ready`),
        fetch(`http://127.0.0.1:${WEB_PORT}/login`),
      ]);
      if (apiRes.ok && webRes.ok) {
        const body = await apiRes.json();
        if (body.database === 'connected' && body.redis === 'connected') {
          readyOk = true;
          break;
        }
      }
    } catch {}
    await sleep(500);
  }

  if (!readyOk) {
    throw new Error(`PinPilot services did not report ready within 90s. Check logs in ${LOGS_DIR}`);
  }

  const lanIp = getLanIp();
  console.log('\n================================================================');
  console.log('  PINPILOT AI IS LIVE (ZERO DOCKER / ZERO SYSTEM DEPENDENCIES)');
  console.log('================================================================');
  console.log(`  Local Dashboard : http://localhost:${WEB_PORT}/login`);
  if (lanIp) {
    console.log(`  LAN Network URL : http://${lanIp}:${WEB_PORT}/login`);
  }
  console.log(`  Swagger API Docs: http://localhost:${API_PORT}/api/docs`);
  console.log(`  Login Email     : ${childEnv.ADMIN_EMAIL || 'owner@pinpilot.local'}`);
  console.log(`  Login Password  : ${childEnv.INITIAL_ADMIN_PASSWORD ? '(saved in data/logs/initial-credentials.txt & .env)' : 'See data/logs/initial-credentials.txt'}`);
  console.log('----------------------------------------------------------------');
  console.log('  Keep this window open while using PinPilot.');
  console.log('  Press Ctrl+C (or run STOP_STANDALONE.bat) to stop safely.');
  console.log('================================================================\n');

  if (process.env.PINPILOT_NO_BROWSER !== '1') {
    try {
      spawn('cmd', ['/c', 'start', '', `http://localhost:${WEB_PORT}/login`], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
    } catch {}
  }

  await new Promise(() => {});
}

main().catch(async (err) => {
  const details = [
    `[${new Date().toISOString()}] [Standalone Error] ${err?.stack || err?.message || err}`,
  ];
  for (const logName of ['postgres.log', 'redis.log', 'api.log', 'worker.log', 'web.log']) {
    const logPath = path.join(LOGS_DIR, logName);
    if (fs.existsSync(logPath)) {
      const lines = fs.readFileSync(logPath, 'utf8').trim().split(/\r?\n/).slice(-15);
      if (lines.length > 0 && lines[0]) {
        details.push(`\n--- ${logName} (last lines) ---\n` + lines.join('\n'));
      }
    }
  }
  const report = details.join('\n');
  try { fs.writeFileSync(path.join(LOGS_DIR, 'launcher-error.log'), report, 'utf8'); } catch {}
  console.error('\n[Standalone Error]', err?.message || err);
  console.error(`Full diagnostic saved to: ${path.join(LOGS_DIR, 'launcher-error.log')}`);
  await shutdown('error', 1);
});
