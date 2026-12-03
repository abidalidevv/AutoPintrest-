/**
 * Runs TypeScript in watch mode (`emitDecoratorMetadata` preserved for NestJS DI + ValidationPipe)
 * and manages restarting `node dist/main.js` cleanly after each zero-error build.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const tscBin = require.resolve('typescript/bin/tsc');
const entryFile = path.resolve(process.cwd(), 'dist', 'main.js');

let apiProc = null;
let restartChain = Promise.resolve();
let debounceTimer = null;
let shuttingDown = false;

function stopApiProcess() {
  return new Promise((resolve) => {
    if (!apiProc || apiProc.exitCode !== null) {
      apiProc = null;
      resolve();
      return;
    }
    const child = apiProc;
    const timeout = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {}
    }, 3000);
    child.once('exit', () => {
      clearTimeout(timeout);
      if (apiProc === child) apiProc = null;
      resolve();
    });
    try {
      child.kill('SIGTERM');
    } catch {
      clearTimeout(timeout);
      apiProc = null;
      resolve();
    }
  });
}

function scheduleRestart() {
  if (shuttingDown) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    restartChain = restartChain
      .then(async () => {
        if (shuttingDown) return;
        await stopApiProcess();
        if (shuttingDown) return;
        apiProc = spawn(process.execPath, [entryFile], {
          stdio: 'inherit',
          env: process.env,
        });
      })
      .catch((err) => {
        console.error('[api:dev-watch] Restart failed:', err);
      });
  }, 150);
}

const tscProc = spawn(
  process.execPath,
  [tscBin, '--watch', '--preserveWatchOutput', '--pretty', 'false'],
  { stdio: ['ignore', 'pipe', 'pipe'], env: process.env },
);

let stdoutBuf = '';
tscProc.stdout.on('data', (chunk) => {
  const text = chunk.toString();
  process.stdout.write(text);
  stdoutBuf += text;
  const lines = stdoutBuf.split(/\r?\n/);
  stdoutBuf = lines.pop() ?? '';
  for (const line of lines) {
    if (/Found 0 errors\b/.test(line)) {
      scheduleRestart();
    }
  }
});

tscProc.stderr.on('data', (chunk) => {
  process.stderr.write(chunk);
});

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  if (debounceTimer) clearTimeout(debounceTimer);
  try {
    tscProc.kill('SIGTERM');
  } catch {}
  await stopApiProcess();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
tscProc.on('exit', async (code) => {
  if (!shuttingDown) {
    await stopApiProcess();
    process.exit(code ?? 1);
  }
});
