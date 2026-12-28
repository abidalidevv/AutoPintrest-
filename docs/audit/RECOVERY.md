# PinPilot recovery and baseline

28 December 2026 | Windows | Phase 0

## Before any upgrade

Stop the API, workers and upload writers. Leave only the local database running. Confirm its data directory, name, user, port and active uploads path. Keep publishing disabled throughout verification. Never point a test at the installed queue.

Keep the original installation, old ZIP and existing files intact. Back up each active uploads directory. The source default is `apps/api/public/uploads`. Some historical files live under `uploads`. Standalone uses its own `apps/api/public/uploads`.

Keep the original token encryption key and private configuration separately in protected storage. Never commit these or the backup itself. Windows DPAPI CurrentUser copies are tied to the current user profile and machine. For transfer to another computer, use a separately protected portable secret backup.

The database dump contains sensitive data. Use a protected local disk, a new private destination and trusted PostgreSQL 16 utilities. Use the PostgreSQL password file or a process-local credential. Keep secrets out of shell history.

## Local PowerShell example

Confirm paths and connection settings before use. Create the parent folders on an encrypted drive. Use a new backup folder name each time. Restore to a separate disposable PostgreSQL cluster.

```powershell
$env:PG_BIN = (Resolve-Path 'PinPilot_Standalone/runtime/postgres/bin').Path
$env:PGHOST = '127.0.0.1'
$env:PGPORT = '5432'
$env:PGUSER = 'pinpilot'
$archive = 'D:\PinPilotBackups\pre-upgrade-01'
node scripts/recovery.mjs create $archive pinpilot apps/api/public/uploads
if ($LASTEXITCODE) { throw 'Snapshot failed' }
node scripts/recovery.mjs verify $archive
if ($LASTEXITCODE) { throw 'Verification failed' }
# Use the isolated restore cluster and a role allowed to create a database there.
$env:PGPORT = '54697'
$env:PGUSER = 'ppcheck'
node scripts/recovery.mjs restore $archive pp_restore_01 'D:\PinPilotRecovery\uploads-01'
if ($LASTEXITCODE) { throw 'Restore failed' }
```

The utility refuses existing targets. It uses pg_dump custom format and pg_restore in a transaction. It checks the archive and every media digest and compares public-table counts. An incomplete run can leave a partial folder or a new empty database. Investigate before starting again with fresh names. Restore only trusted archives. Checksums detect accidental changes and do not authenticate a backup.

Check tenant ownership, Pin and board relationships, one known PNG and a synthetic encrypted credential. Check the restored schema and read every affected model. Back up roles, grants, remote media and external services independently if they are in use. Redis queue state is excluded. Never replay old jobs without comparing pending reservations to external receipts first.

## Schema routes

- For a new database or a tracked database with the first two migrations, use the local Prisma CLI with `migrate deploy --schema packages/database/prisma/schema.prisma` after verifying the target. Test the upgrade on a copy before any live change.
- For a standalone database without migration history, first compare the actual database with the exact schema represented by these three migrations. Use `migrate diff --from-schema-datasource packages/database/prisma/schema.prisma --to-schema-datamodel backups/phase0-a1ed800-20261228/source/packages/database/prisma/schema.prisma --exit-code` with the isolated target set in DATABASE_URL. Continue only for an empty diff, a verified backup and no existing conflicting migration records.
- At this revision only, the matched standalone copy can be baselined with Prisma `migrate resolve --applied` for each of `20261119203403_init`, `20261119210110_add_sessions_table` and `20261228000100_restore_current_schema` in order. Use the same schema path. Then deploy 20261228000200_delivery_approval normally and diff against the current packages/database/prisma/schema.prisma. Check archived mock receipts and review old pending bookings before enabling a worker. If the checkpoint is missing, recreate the baseline in a disposable database from only the first three migrations. A partial match needs a reviewed repair. Never mark future migrations applied by assumption.
- Roll back by keeping the upgraded instance offline and returning to the original matching database, media, key and application revision together. If the original is lost, restore to a new isolated destination and verify before switching. Do not reset, drop or overwrite the working database.

## Snapshot and launch paths

The local checkpoint `backups/phase0-a1ed800-20261228` has a file digest manifest, source copy, media trees, launcher references and separately protected settings. It excludes dependencies, runtime binaries, generated builds and the actual owner database. This is a local labelled snapshot. No Git tag was created. The manifest records both previously deleted launchers and four pre-existing modified files.

The root launcher calls the precompiled standalone edition. Source edits do not update that edition. Do not distribute the old ZIP. A Windows release needs the correct version of Node, PostgreSQL utilities and server, Redis, runtime DLLs, native Windows dependencies, compiled API, web and worker, Prisma client, current schema, seed, launch and stop scripts and a private first-run configuration. Exclude live data, credentials, local settings, logs and backups. Require clean installation and restart checks before distribution.
