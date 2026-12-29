import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const DATA_DIR = path.join(ROOT, 'data');
const PIDS_FILE = path.join(DATA_DIR, 'pids.json');
const PG_BIN = path.join(ROOT, 'runtime', 'postgres', 'bin');
const PG_DATA = path.join(DATA_DIR, 'postgres');

function killPidTree(pid) {
  if (!pid) return;
  try {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } catch {}
}

if (fs.existsSync(PIDS_FILE)) {
  try {
    const pids = JSON.parse(fs.readFileSync(PIDS_FILE, 'utf8'));
    for (const k of ['webPid', 'workerPid', 'apiPid', 'redisPid']) {
      if (pids[k]) killPidTree(pids[k]);
    }
  } catch {}
  try {
    fs.unlinkSync(PIDS_FILE);
  } catch {}
}

if (fs.existsSync(path.join(PG_DATA, 'postmaster.pid'))) {
  try {
    execFileSync(path.join(PG_BIN, 'pg_ctl.exe'), ['-D', PG_DATA, '-m', 'fast', 'stop'], {
      stdio: 'ignore',
      windowsHide: true,
    });
  } catch {}
}

console.log('PinPilot Standalone services stopped cleanly.');
