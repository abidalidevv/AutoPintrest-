> **Current Status (29 December 2026):** All **Phases 0–20 + Pin Storage + Final Engineering Pass** are implemented and verified (**`48/48` Vitest suites, `358/358` tests**, **`8/8` lint, `10/10` monorepo build**, **`13` Prisma migrations / `39` models**, Sharp `concurrency(1)` stability `40/40`, multi-drive `version: 2` backup/restore in `scripts/recovery.mjs`, `LOW_DISK_WARNING`, and Garden Crafted read-only pilot). Live Pinterest publishing remains disabled (`DRY_RUN_DEFAULT=true`). See [FINAL_RELEASE_REPORT.md](../../FINAL_RELEASE_REPORT.md) and [OWNER_SETUP_GUIDE.md](../../OWNER_SETUP_GUIDE.md). The historical 27–29 Dec logs below are preserved verbatim for audit traceability.

# PinPilot AI | Audit log

**27 December 2026 · Windows working tree · master · a1ed800 plus local changes**

**Decision** — Hold live Autopilot and distribution of the existing standalone ZIP. The campaign limit failed in a reproducible planning test, and the archive failed two integrity checks. No pins were published.

[Next work and acceptance tests](NEXT_WORK.md) · [Project reference](../../PINPILOT_CHATGPT_PROJECT_BRIEF.md)

## Baseline

- The previous Windows access problem is resolved. The working folder is `C:\Users\Ali\Desktop\pintrest`. No new source ZIP is required.
- Pre-existing edits were present in `apps/api/src/services/publishing.service.ts`, `apps/web/src/app/campaigns/page.tsx`, `apps/worker/src/generation-processor.ts` and `docs/PinPilot_User_Guide.html`. Root launchers `run.bat` and `RUN_PINPILOT.bat` were already deleted. This review preserved those changes.
- Source and generated SQL agree on 35 mapped table names. Prisma declares 35 models and 7 enums. The original pasted brief's count of 30 was incorrect. The checked-in project brief already says 35. This comparison covers names, not a running database or column-level parity.
- Inventory includes 16 Next.js page files, 95 HTTP method decorators in 14 controller files and 27 Vitest test files. These are source counts. Runtime availability requires separate checks.
- The older `AUDIT_SUMMARY.md` refers to commit `b15b8bc`. Previous test counts in `DEVELOPMENT_STATUS.md` are historical.

## Work already present in source

| Area from the original plan | Evidence | Still to verify |
| --- | --- | --- |
| Website detection and bulk import | Websites controller and web API client expose `auto-detect` and `bulk-import` | Sitemap pagination, deduplication and manual corrections |
| Niche suggestions | Niches controller and web client expose `auto-fill` | Manual override survives save and reload |
| Pinterest setup | Pinterest controller and client expose `credentials` and `connect-token` | Sandbox connection, board sync and renewal |
| Mode C | Generation worker checks FULL_WORKFLOW, no hard failures and score ≥60. API and worker use the round-robin planner | Resolve findings A1–A3 before live use |
| Provider pooling | Key pool, Groq, Cerebras, OpenRouter, NASA and Openverse code present. Settings exposes `test-ai` | End-to-end provider selection and fallback under simulated failures |
| Public images | Both publishing paths reference `PUBLIC_ASSET_BASE_URL`. Worker also reads `R2_PUBLIC_URL` | Consistent URL handling and external HTTPS fetch |

Redis circuit sharing is present in the API Redis service and worker publishing processor. The unit test uses a simulated store. Two-process behavior remains unverified.

## Findings

### A1 · Reproduced · Mode C exceeds the campaign budget

Both Autopilot callers forward `dailyPinCap` as `dailyCap`. In `packages/integrations/src/autopilot-planner.ts` the candidate field is declared but the planning loop only deducts account capacity. The original pooling test checks account capacity and duplicate URLs without providing a campaign budget.

With a campaign cap of **1**, three unique URLs and 15 account slots, the planner returned **3 assignments** at +5, +25 and +45 minutes. Expected at most one. This was an in-memory experiment using synthetic data.

Reproduce from the repository root in PowerShell with Node 26.13.0.

```powershell
@'
import {planAutopilotRoundRobin as plan} from './packages/integrations/src/autopilot-planner.ts';
const now = new Date('2026-12-27T06:00:00Z');
const account = {accountId:'a', userId:'u', defaultBoardId:'b', boardIds:['b'], pinsScheduledLast24h:0, dailySafeCap:15, recentDestinationUrls24h:[]};
for (const [dailyCap,count] of [[1,3],[15,6]]) {
  const items=Array.from({length:count},(_,i)=>({id:String(i),campaignId:'c',userId:'u',websiteId:'w',dailyCap,destinationUrl:'https://garden.example/'+i}));
  const result=plan(items,[account],now,{rng:()=>0});
  console.log({dailyCap,count,assigned:result.assignments.length,minutes:result.assignments.map(a=>a.delayMs/60000)});
}
'@ | node --input-type=module
```

### A2 · Source finding · Limits vary by scheduling path

- `apps/api/src/services/publishing.service.ts` and `apps/worker/src/worker-engine.ts` both pass a fixed daily account cap of 15. The separate `SlotPlanner` in `packages/integrations/src/scheduler.ts` defines 5, 10, 15 and 25 based on account age. The second fixture above assigned all six URLs with the fixed cap. It does not simulate account age.
- Both callers use pin creation time to load recent activity. A pin created two days ago and scheduled for today can fall outside that query. Check scheduled and published times around the proposed slot.
- Manual scheduling computes the base time plus a per-item interval. The reviewed loop did not invoke the shared 24-hour URL check. Test the full path before concluding what reaches Pinterest.
- The round-robin planner starts in 5–9 minutes and defaults to 20–35 minutes between subsequent slots within one plan. The separate slot planner defaults to 30 minutes. A duplicate-URL cooldown and a delay before the first pin are different requirements.

### A3 · Source finding · Publishing checks differ

The API publisher rejects recognized local hosts in production without a public base. The worker image resolver can return the original local or malformed URL. The worker pause check also returns false on Redis lookup errors. Test both paths with a fake publisher and controlled Redis outage. No live failure was induced.

### A4 · Reproduced · Existing Windows archive fails to open

`PinPilot_Standalone.zip` was 140,288,000 bytes. The ZIP end-of-central-directory marker was absent from the final 65,557 bytes. .NET ZipFile.OpenRead failed and Windows tar reported decompression failure with exit code 1. The underlying cause is unknown. The unpacked directory exists and contains the start and stop scripts, runtime, SQL and a local environment file. It was not launched or repackaged. Preserve the current files and exclude local configuration and data from distributable builds.

```powershell
$zip = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path '.\PinPilot_Standalone.zip').Path)
if ($zip) { $zip.Dispose() }
tar.exe -tf .\PinPilot_Standalone.zip 1>$null
$LASTEXITCODE
```

## Checks run

**50 tests passed in 8 selected files** with Vitest 5.1.1. The separate campaign-limit reproduction above is outside those 50 assertions.

```powershell
& .\node_modules\.bin\vitest.cmd run tests/autopilot-and-pools.test.ts tests/m6-scheduler-worker.test.ts tests/m5-quality-gate.test.ts tests/m7-rules-winner.test.ts tests/m8-analytics-attribution.test.ts tests/m4-pinterest-export.test.ts tests/utm-builder.test.ts tests/unit-economics.test.ts --maxWorkers=2
```

**Passed** — Prisma schema validation with a process-local dummy database URL. TypeScript checks succeeded separately for API, worker and web with zero diagnostics.

```powershell
foreach ($app in @('api','worker','web')) {
  & .\node_modules\.bin\tsc.cmd --project "apps/$app/tsconfig.json" --noEmit --incremental false --pretty false
}
# In a disposable PowerShell session
$env:DATABASE_URL='postgresql://fixture:fixture@127.0.0.1:5432/offline_validation'
& .\packages\database\node_modules\.bin\prisma.cmd validate --schema packages/database/prisma/schema.prisma
```

**Pending** — Remaining 19 test files, database and Redis integration, full clean build, browser walkthrough, security review, real provider connectivity, public asset delivery and clean Windows start/stop. Some remaining tests contain database cleanup calls. Use an isolated fixture before running them.

This entry records review and documentation only. No application code, launchers, database records, credentials, ZIPs or publishing settings were changed.

## 27 December 2026 · Expanded source and scale audit

The [phased issue register](../../roadmap_issues.md) supersedes the earlier sequence. It records 75 items, including 16 with a reproduction or direct artifact check. Start with data preservation and isolation of real sends. Keep mock and live reporting separate.

- Scanned 221 tracked files under apps, packages, scripts and tests. Traced the main product flows and examined the local Windows launcher and ZIP. No production services were started.
- The expanded run passed 76 tests in 13 files, including the earlier subset. Fourteen test files still need isolation. API, worker and web type checks and Prisma validation passed again. The original Windows archive failed both integrity checks again.
- Offline checks reproduced a batch Publish Now call while paused, synthetic revenue on empty input, incorrect campaign capacity, wrong-board fallback, incomplete WordPress paging, repeated offline content, three unique PNG outputs across eight templates with fixed input, a cooling-key selection, relative CSV media paths and repeated Google resource prefixes.
- Scope remains documentation only. No application fixes or live verification are claimed. Only the roadmap and these two tracking documents were updated during this pass.

## 27 December 2026 · Article rotation planning

Recorded the owner's per-article variation goal and proposed a fair release order across websites in [the scheduling plan](../../roadmap_issues.md#article-rotation-and-scheduled-rss-releases). A source feed imports articles. A separate outbound feed releases selected Pins on schedule. The rotation is proposed and has not been implemented or runtime-tested.

## 27 December 2026 - Full test run and second review

**Decision** - Hold the release. No repair has shipped. The 75 original IDs remain. Added 12 rows across phases 1, 3, 5, 7 and 9. Updated evidence for 00.2, 02.1, 03.4 and 07.5. The [register](../../roadmap_issues.md#issue-register) now has 87 open entries. Some entries concern missing verification or operational risks. Each row has a proposed correction and acceptance check.

### Scope and isolation

- Base `a1ed800` plus the same six pre-existing working-tree changes. Only the three audit Markdown files were edited in the project. No owner database, credentials, live account, queue, launcher, archive or application source was changed.
- Re-inventoried 221 files under apps, packages, scripts and tests. Parsed 195 TS, TSX and MJS files with zero TypeScript syntax diagnostics. All ten package manifests in scope parsed. TypeScript no-emit checks passed for all three apps and seven packages. Prisma validation passed.
- Manual review targeted the paths below. Automated parsing is tree-wide for these sources. A manual line-by-line review of every file and runtime branch is still incomplete.
- Used temporary folders and a disposable PostgreSQL 16 cluster. Verified the cluster data directory before database commands. Temporary credentials, offline fetch, sandbox accounts and synthetic data only. No real Pin sent. Temporary database server stopped after the runs.
- Bundled Redis did not start here. Windows returned a Cygwin access error. Docker was unavailable. The final run used an in-memory queue substitute for add, bulk add, lookup, removal and close. It cannot verify delivery, locks, retries, deduplication, timing, recovery or pause across processes. This limitation does not establish a Redis defect on the owner's PC.

### Test result and repeat procedure

| Check | Result | Interpretation |
| --- | --- | --- |
| Final consolidated Vitest run, all 27 files, 53.86 s | 254 passed, 2 failed, 256 total. 25 files fully passed. | Fresh seeded database from the standalone SQL. Offline transport and queue substitute. No overlap in the total. |
| M7 public URL assertion at line 786 | DNS ENOTFOUND for example.com | The positive DNS check could not complete in isolation. |
| M9 public URL assertion at lines 90-94 | DNS ENOTFOUND for deliciouseats.com | Repeat both positive checks with controlled DNS and separately in an authorized connected environment. |
| Earlier M5 localhost assertion at line 408 | Failed with PINTEREST_DRY_RUN forced true. Passed in the consolidated run with this override absent. | The resolver supplies a dry-run fallback. External fetch stayed blocked and credentials were synthetic in both runs. |
| Earlier partial runs | 84 tests across 14 files and 103 across 8 had two authentication tests in common. | These totals overlap. The consolidated run supersedes them. |

For a repeat, use a new isolated test directory and database. Verify the resolved database, queue and cleanup paths before running any suite. The M3 batch, M7 and M9 tests can remove files relative to the process working directory. Set PINPILOT_ROOT and UPLOADS_DIR to scratch paths, give the process a test-only environment, and block outbound provider transport. Apply the standalone SQL and current source seed to one disposable database. Apply both repository migrations in order to a second blank database. Keep the latter separate from application tests.

The consolidated command used Vitest with a temporary config, forks, isolated scratch working directories, a BullMQ alias, disabled file parallelism, 30-second test timeouts and 40-second hook timeouts. Temporary helpers were outside the project. Recreate these fixtures or provide dedicated disposable Redis before repeating. Never run cleanup suites against a working installation. A reusable test harness remains part of phase 9.

### Database and state evidence

| IDs | Fixture and observation | Required result |
| --- | --- | --- |
| 00.1 | Both migrations applied cleanly to a blank database, leaving 31 tables. Prisma migrate diff against the current model returned exit 2. Missing four tables, 11 columns on existing tables, 11 indexes, seven foreign keys, BatchStatus and REVIEWED, SELECTED, ARCHIVED on PinStatus. The article_id nullability also differs. Standalone SQL created 35 tables and diff returned exit 0. | Match the Prisma model through a forward upgrade on both paths. Preserve populated rows and prove rollback. Empty schema parity says nothing about installed user data. |
| 00.1 | Prisma findFirst on migration-only DB failed with P2021 for GenerationBatch and P2022 for Campaign.topicBrief, Website.ga4PropertyId and PinCreative.batchId. | Read each model on a new installation and a restored copy. |
| 00.2 | One synthetic account in an outer rollback transaction. Called the disconnect service with transaction binding and stub audit and breaker side effects. Board, Pin, job, attempt, publish log, daily Pinterest analytics and attribution each fell from one row to zero. Creative remained. Rolled back fixture. | Separate revocation from deletion. Stop pending sends, retain permitted history and test reconnection. |
| 01.8 | Real Prisma update through the creative service changed a scheduled URL from /a to /b. Reading the Pin relation returned /b with both statuses still SCHEDULED. The worker read path was inspected only. | Editing must invalidate the old delivery version and require fresh review. |
| 02.1, 01.9 | An invalid PORT on synthetic production config returned development defaults instead of preserving the supplied URL and key. Both boolean strings false parsed as true in a separate test. | Stop startup on invalid production config with a redacted error. Test missing, true, false and malformed settings in API and worker. |

### Scheduling, form and failure probes

- **03.1 and 03.4** - With a fixed random source and a 30-minute minimum, two calls 60 seconds apart chose slots one minute apart, even with the first URL and count supplied. A separate in-memory run passed 10,000 distinct candidates from 100 websites and 1,000 fake account slots into the planner. It assigned all 10,000 despite a cap of five per campaign across 100 campaigns. At most 500 would fit those campaign caps. This bypassed page limits for a component test. It measured neither publishing capacity nor real account support.
- **03.11 and 05.8** - Transpiled the current DTO and service sources, ran the Nest validation pipe with transform, whitelist and forbidNonWhitelisted, then captured creates using a repository double. Campaign budget 2 became 5, interval was absent and inactive became active. Website frequency 180 became 60.
- **03.12 through 03.14** - The DTO accepted a malformed date. On the service path, two past slots both received zero delay. Reversing the database result reversed slot order. No eligible account left a single candidate absent from every planner count.
- **05.9 and 07.10** - Evaluated the actual Studio effect callbacks with stub setters, then the budget payload expression. Both selections reset to A after choosing B. Zero became 50. Browser confirmation remains open.
- **07.5, 07.11 and 07.12** - Exercised the generation processor with two fixed concepts, a simulated ENOSPC renderer, then a failing final audit write and replay with stub persistence. Zero output was reported as partial. A later audit-only fault changed a completed batch to failed. Replay produced four insert attempts for two distinct logical items. These are processor-level fault injections. Physical disk exhaustion, worker termination and real queue retries remain untested.

### Remaining release conditions

Pass the [next-work checklist](NEXT_WORK.md) and the ten phase exits. Prioritize backup restoration, migration parity, disconnect retention and dispatch controls. Verify real disposable Redis, independent processes, Windows lifecycle, browser forms, recovery after abrupt interruption and a limited authorized pilot separately. Preserve the failed archive as evidence.

## 28 December 2026 - Recovery and dispatch checkpoint

**Release hold remains.** Both phases are in progress. No real Pinterest publish, account change, owner database upgrade, production rollout, Git push or Windows package replacement took place.

### Phase 0 findings and changes

- The local labelled checkpoint `backups/phase0-a1ed800-20261228` has 269 source and documentation files, 36 media-tree files and five launcher references. All 310 SHA-256 digests matched on recheck. The two environment copies were protected with Windows DPAPI and round-tripped under the current profile. The source manifest preserves the initial four modified files and two deletions. No release tag was created.
- 00.1 is verified on fixtures. Migration `20261228000100_restore_current_schema` upgraded the legacy schema with a sentinel user intact. Fresh deployment, upgraded legacy schema and an isolated standalone baseline produced empty Prisma schema diffs. For an existing unmanaged database see [the baseline instructions](RECOVERY.md).
- 00.2 is implemented for local disconnect. The API previews affected rows, removes local credentials, disables the account and cancels pending work. In-flight deliveries require receipt checks. History and board references survive. The test reconnects the same identity and rejects reassignment to a different owner. This does not revoke authorization on the provider website.
- 00.3 now uses `scripts/recovery.mjs`. The old JSON helper only validates exports. Restored a disposable PostgreSQL snapshot to a fresh database and uploads directory. Verified 36 tables including migration metadata, 35 PNGs, ownership and decryption of a synthetic token. An existing destination database and modified media inventory both failed as expected. Local owner DB readiness at port 5432 still returned no response. No owner database backup is claimed.
- 00.4 is partial. The root launcher starts previously compiled standalone code. Signed release, clean build, installer and restart checks remain outstanding. The prior damaged ZIP and local edits remain intact.

### Phase 1 changes

- API and worker read the shared pause and dry-run policy. Missing, malformed or unreachable Redis state blocks dispatch. Redis acknowledgement is required for pause changes. Saving settings initializes a missing pause key to paused. A worker defers a paused job. Campaign pause and resume now specify the intended state.
- A simulation writes DRY_RUN_READY and SIMULATED without an external ID, public URL, publish timestamp or real success log. Live dispatch requires explicit process opt-in and an active shared policy. The review queue and reports still need browser verification. Previously created mock receipts remain unclassified.
- Mode C prepares drafts. Its scheduling endpoint offers suggestions only. The old automatic sweep was removed. Use explicit account and board selection. Unattended posting remains on hold.
- Scheduling checks the creative version when reserving, rejects duplicate IDs, malformed or stale timestamps and respects request order. Each reservation has a fresh queue ID. Both senders recheck the claimed job, ownership, active account and campaign, creative version and credentials. Scheduled metadata edits are blocked. Editable content returns to draft. Race and recovery testing with independent workers is still required.
- 01.9 was verified for literal false and invalid config. Invalid settings stop validation instead of switching to unrelated defaults.
- Remaining risks include historical analytics and synthetic traffic/revenue fallbacks (08.1 and 08.2), approval evidence across old reservations, delayed job recovery, provider token refresh, Redis restarts and budget enforcement. Existing work in these areas is not signed off.

### Reconnected workspace verification

Fixed the nullable Prisma filter in `packages/database/src/dispatch.ts`. Compiled database, config and shared packages and passed no-emit checks for API, worker and web. The final single run on a newly migrated and seeded disposable PostgreSQL database passed **264 tests across 29 files** in 54.65 seconds. The test server stopped cleanly.

The temporary Vitest configuration used forks, separate scratch paths, offline fetch and an in-memory queue substitute. M7 and M9 now supply deterministic positive DNS responses for their URL assertions. Mock publication tests verify simulation semantics. M5 supplies a separate historical receipt fixture for duplicate protection. Seven new dispatch checks cover failure to acknowledge pause, Redis policy failures, paused batch and single dispatch, worker deferral, invalid dates, authorization and boolean parsing. The result does not certify live DNS, real Redis timing or a Windows release. Keep workers off when restoring. See [next work](NEXT_WORK.md).

## 29 December 2026 - Phases 4–9 Completion & Full Suite Verification

- **Phases implemented**: Completed Phases 4 (`04.1–04.4`), 5 (`05.1–05.9`), 6 (`06.1–06.10`), 7 (`07.1–07.12`), 8 (`08.1–08.10`), and 9 (`09.1–09.6`).
- **Build & schema**: `pnpm build` succeeded across all **10/10** workspace projects (`@pinpilot/config`, `shared`, `database`, `integrations`, `pin-render`, `ai`, `analytics`, `api`, `worker`, `web`). All 7 Prisma migrations deployed cleanly onto fresh PostgreSQL 16 with `prisma migrate diff --exit-code` reporting zero schema drift.
- **Full test verification (`run_full_suite.ps1`)**: Real isolated Redis 8 kill/restart persistence verified (`PONG -> SAVE -> kill -> restart -> restored=true`). Full Vitest suite passed **36/36 files (307/307 tests, 0 failures, 0 skipped)** including `phase4-external-delivery`, `phase5-6-ingestion-quality`, `phase7-bulk-safety`, `phase8-analytics-truth`, `phase9-redis-recovery`, and post-audit bottleneck fixes (RSS entity decoding, angle-varied offline Pin copy, renderer CDN redirect/SSRF handling, worker orphan cleanup & regen thumbnails, reconciler shared BullMQ queues, inline `ArticleVersion` creation, parallel multi-site sync, bounded calendar/ledger queries, and concurrent analytics sync).
- **Remaining operator items**: Real Pinterest/GA4/AdSense live OAuth pilot remains gated on owner credentials; USB drive `G:\` was not mounted during this verification pass.
