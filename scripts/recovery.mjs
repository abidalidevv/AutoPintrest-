// Offline only. See docs/audit/RECOVERY.md. No shell, no overwrites, no worker startup.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function check(ok, reason) {
  if (!ok) throw new Error(reason);
}

function pg(tool, args) {
  const bin = process.env.PG_BIN;
  check(bin && path.isAbsolute(bin), 'PG_BIN must point to the PostgreSQL utilities');
  const exe = path.join(bin, tool + (process.platform === 'win32' ? '.exe' : ''));
  const result = spawnSync(exe, args, {
    windowsHide: true, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, PGCLIENTENCODING: 'UTF8', PGCONNECT_TIMEOUT: '5' },
  });
  if (result.error) throw result.error;
  check(result.status === 0, tool + ' failed. ' + result.stderr.trim());
  return result.stdout.trim();
}

function counts(db) {
  // Generate and run one quoted SELECT per public table, including migration history.
  const q = "SELECT format('SELECT %L AS name, count(*) AS n FROM %I.%I', tablename, schemaname, tablename) FROM pg_tables WHERE schemaname='public' ORDER BY tablename";
  const query = sql => pg('psql', ['-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-d', db, '-c', sql]);
  const statements = query(q);
  check(statements.length > 0, 'No public tables');
  const result = JSON.parse(query('SELECT json_object_agg(name,n::text ORDER BY name) FROM (' +
    statements.split(/\r?\n/).join(' UNION ALL ') + ') t'));
  check(['users', 'websites', 'pins', 'pin_creatives'].every(t => Object.hasOwn(result, t)), 'Unexpected database');
  return result;
}

async function digest(file) {
  const hash = createHash('sha256');
  check(fs.lstatSync(file).isFile(), 'Expected regular file');
  for await (const data of fs.createReadStream(file)) hash.update(data);
  return hash.digest('hex');
}

async function inventory(dir, prefix = '') {
  check(fs.lstatSync(dir).isDirectory(), 'Uploads directory unavailable or linked');
  const entries = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name);
    const key = prefix + name;
    if (fs.lstatSync(file).isDirectory()) entries.push(...await inventory(file, key + '/'));
    else entries.push([key, await digest(file)]);
  }
  return entries;
}

function same(a, b, reason) {
  check(JSON.stringify(a) === JSON.stringify(b), reason);
}

function outside(folder, other) {
  const rel = path.relative(folder, other);
  return path.isAbsolute(rel) || rel === '..' || rel.startsWith('..' + path.sep);
}

function freshPath(target, source) {
  const absolute = path.resolve(target);
  const real = path.join(fs.realpathSync(path.dirname(absolute)), path.basename(absolute));
  check(outside(source, real) && outside(real, source), 'Source and destination overlap');
  check(!fs.existsSync(real), 'Destination must be new');
  return real;
}

async function copyMedia(from, to, expected) {
  fs.mkdirSync(to);
  for (const [key] of expected) {
    const dest = path.join(to, key);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(from, key), dest, fs.constants.COPYFILE_EXCL);
  }
  same(await inventory(to), expected, 'Copied media failed verification');
}

async function verify(dir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  check(manifest.version === 1, 'Unknown backup format');
  same(await digest(path.join(dir, 'database.dump')), manifest.dump, 'Database archive checksum mismatch');
  same(await inventory(path.join(dir, 'uploads')), manifest.files, 'Missing, modified or extra media');
  return manifest;
}

async function main([mode, location, db, uploads, ...extra]) {
  check(['create', 'verify', 'restore'].includes(mode) && location && extra.length === 0,
    'Usage: node scripts/recovery.mjs create|restore NEW_OR_EXISTING_BACKUP DB UPLOADS, or verify BACKUP');
  if (mode === 'verify') {
    await verify(location);
    console.log('Archive and media checksums verified. No database restored.');
    return;
  }
  check(['localhost', '127.0.0.1', '::1'].includes(process.env.PGHOST) &&
    /^\d+$/.test(process.env.PGPORT ?? '') && process.env.PGUSER && !process.env.PGSERVICE && !process.env.PGHOSTADDR,
    'Set PGHOST to loopback, PGPORT and PGUSER explicitly without service overrides');
  check(uploads && /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(db), 'Expected database name and uploads path');
  if (mode === 'create') {
    const source = fs.realpathSync(uploads);
    const dir = freshPath(location, source);
    const tables = counts(db);
    const files = await inventory(source);
    fs.mkdirSync(dir, { mode: 0o700 });
    const dump = path.join(dir, 'database.dump');
    pg('pg_dump', ['-Fc', '--no-owner', '--no-acl', '-f', dump, '-d', db]);
    pg('pg_restore', ['--list', dump]);
    await copyMedia(source, path.join(dir, 'uploads'), files);
    same(counts(db), tables, 'Table counts changed during snapshot');
    same(await inventory(source), files, 'Source media changed during snapshot');
    const manifest = { version: 1, date: new Date().toISOString(), db, tables, dump: await digest(dump), files };
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' });
    console.log('Snapshot complete. Verify with an isolated restore before upgrading.');
  } else {
    const dir = fs.realpathSync(location);
    const target = freshPath(uploads, dir);
    const manifest = await verify(dir);
    check(db !== manifest.db && /^pp_restore_[a-z0-9_]+$/.test(db), 'Use a new pp_restore_ database');
    // createdb fails if the destination already exists. Never clean or overwrite a database.
    pg('createdb', ['-T', 'template0', db]);
    pg('pg_restore', ['--single-transaction', '--exit-on-error', '--no-owner', '--no-acl', '-d', db, path.join(dir, 'database.dump')]);
    same(counts(db), manifest.tables, 'Restored table counts differ');
    await copyMedia(path.join(dir, 'uploads'), target, manifest.files);
    console.log('Restored and verified', Object.keys(manifest.tables).length, 'tables and', manifest.files.length, 'files. Workers remain off.');
  }
}

main(process.argv.slice(2)).catch(error => {
  console.error('Recovery stopped:', error.message);
  process.exitCode = 1;
});
