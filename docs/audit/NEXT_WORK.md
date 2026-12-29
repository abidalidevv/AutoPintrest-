# PinPilot AI | Next work

## 29 December 2026 - Phases 0–20 + Final Engineering Pass Complete

All roadmap phases **0–9** (`00.1–09.6`), Master Plan phases **10–20**, `Settings -> Pin Storage`, multi-drive `version: 2` backup/restore, Sharp Windows stability (`concurrency(1)`), `LOW_DISK_WARNING`, and the `extractStepsFromArticleText` `<ol>`/`<ul>` fix have been verified across **`48/48` Vitest suites (`358/358` tests)**, **`8/8` lint**, **`10/10` monorepo build**, fresh PostgreSQL 16 (`13` migrations, `39` models, `0` drift), and real isolated Redis 8 kill/restart persistence. See [FINAL_RELEASE_REPORT.md](../../FINAL_RELEASE_REPORT.md), [OWNER_SETUP_GUIDE.md](../../OWNER_SETUP_GUIDE.md), and [ANTIGRAVITY_HANDOVER.md](../../ANTIGRAVITY_HANDOVER.md).

- [x] **Phases 0–9**: Complete security, schema, scheduling, ingestion, quality, billing/cost, analytics truth, and standalone foundation (`36/36` suites, `307/307` tests).
- [x] **Phases 10–13**: Fail-closed RSS/CSV channel separation, leased discovery & Auto drafts (`Phase 11`), public R2/HTTPS asset sync & 5,000-item RSS bound (`Phase 12`), and consent-gated Mode C Sandbox route (`Phase 13`).
- [x] **Phases 14–16**: Editorial rendering engine with bundled fonts & WCAG contrast (`Phase 14`), per-site isolated Brand Kits + 8 families + Studio live preview (`Phase 15`), and topic-relevance + grounded copy + exact batch reconciliation (`Phase 16`).
- [x] **Phases 17–19**: Sample-gated analytics & template recommendations (`Phase 17`), 100×100×1,000×1M capacity + chaos recovery (`Phase 18`), tracked release/verification scripts, clean `PinPilot_Standalone.zip` & `PinPilot_Source.zip`, upgrade/rollback rehearsal, and full documentation sync (`Phase 19`).

### Operator-Only / Hardware Actions Left
- [ ] Mount USB flash drive `G:\` and copy the verified `PinPilot_Standalone.zip` (or extract cleanly on a second Windows PC for offline hardware smoke check).
- [ ] Before live publishing (`DRY_RUN_DEFAULT=false`, `PINTEREST_DRY_RUN=false`), back up owner DB & uploads (`node scripts/recovery.mjs create ...`), perform controlled `TOKEN_ENCRYPTION_KEY` / secret rotation (re-encrypting any stored credentials before replacing `.env`), configure public HTTPS image hosting (`R2_PUBLIC_URL`), connect real Pinterest Business / Google GA4 & AdSense OAuth apps, and run a 5–10 site pilot.

---

## Earlier Summary - Phases 0–9 Complete (Historical)

All 10 phases (`00.1–09.6`) from [the audit roadmap](../../roadmap_issues.md) have been implemented and verified across **36/36 Vitest suites (`307/307` tests)**, **10/10 monorepo build**, real isolated PostgreSQL 16 migrations + schema diff, real isolated Redis 8 kill/restart persistence, and clean-PATH standalone ZIP verification (`test_usb_standalone.ps1`). See [AUDIT_LOG.md](AUDIT_LOG.md#29-december-2026---phases-49-completion--full-suite-verification).

- [x] **Phases 0–3**: Backup/recovery, forward schema parity, disconnect retention, dispatch safety gates, multi-account OAuth isolation, and reservation/recovery limits.
- [x] **Phase 4 (`04.1–04.4`)**: Explicit 2-step preview/confirm CSV export (`ExternalDeliveryService`) and verified site RSS feeds.
- [x] **Phase 5 (`05.1–05.9`)**: SSRF-safe bounded ingestion, resumable WordPress backfill, sitemap reconciliation, article versioning + `NEEDS_REVIEW`, scheduled worker sync, server search, and Studio selection preservation.
- [x] **Phase 6 (`06.1–06.10`)**: Article-grounded quality gate, 8 distinct PNG templates, multi-page stock dedup, worker `phash` + `altText` + attribution storage, and `REGENERATE_REQUIRED` worker processing.
- [x] **Phase 7 (`07.1–07.12`)**: Key pool exhaustion backoff, explicit failover opt-in, ceilings, `$0` budget preservation, disk preflight, atomic completion/CostRecord/AuditLog, real `300x450` thumbnails, idle-stop polling, and cached URL status pills.
- [x] **Phase 8 (`08.1–08.10`)**: Removal of synthetic fallbacks, normalized GA4/AdSense prefixes, per-site Google account & domain filters, multi-day timeseries buckets, pre-aggregated `getTopPins`, cursor-paginated sync, placement-aware ledger, and Margin vs ROI separation.
- [x] **Phase 9 (`09.1–09.6`)**: Truthful `/integrations` health telemetry, machine-local secrets & SQL migrations in standalone launcher, full build (`10/10`), full test suite (`36/36`), and standalone ZIP verification.

### Operator-Only / Hardware Actions Left
- [ ] Mount USB flash drive `G:\` and copy the verified `PinPilot_Standalone.zip` (or `PinPilot_Standalone` folder).
- [ ] Before live publishing (`DRY_RUN_DEFAULT=false`), rotate secrets in local `.env`, connect real Pinterest Business / Google GA4 & AdSense OAuth apps, and run a 5–10 site pilot.

---

## Earlier implementation plan (Historical Archive)

**27 December 2026 · Current plan** — [Open the phased issue register](../../roadmap_issues.md). Begin with backup and restore verification, then isolate every publishing path and stop synthetic analytics writes. Campaign-cap work follows those protections. The earlier checklist below is retained for historical detail.

[Audit evidence and reproduction](AUDIT_LOG.md) · [Project context](../../PINPILOT_CHATGPT_PROJECT_BRIEF.md)

## Current repair order after the second review

**Status** - Audit and proposed fixes saved. No implementation phase signed off. The [87 open entries](../../roadmap_issues.md#issue-register) include 29 P0, 54 P1 and four P2 items. [Read the test evidence](AUDIT_LOG.md#27-december-2026---full-test-run-and-second-review) before changing code.

### Phase 0 first

- [ ] Record the base revision, preserve local edits and create a recoverable copy of the database, uploads and necessary configuration. Keep private values out of the repository. Prove actual restoration to an isolated instance with row counts, content, ownership and media checks. A checksum alone is insufficient.
- [ ] Fix 00.1 with a forward migration. Exercise a blank install, a migration-only DB and a restored standalone copy. Require an empty schema diff, passing Prisma reads on all affected models and unchanged business data.
- [ ] Fix 00.2 without disconnecting a real account during testing. Start with a synthetic Pin, job, attempt, publish log and metrics. Revoke access, stop pending work, verify permitted history and reconnect without duplication.
- [ ] Verify the launch path and rollback procedure. Do not distribute the failed ZIP.

### Next checkpoints

- [ ] Phase 1 covers the shared publish gate, emergency pause, truthful send results, immutable approvals, boolean parsing and stale schedule containment. Include 01.8, 01.9 and 03.12 in the no-send regression suite. Block synthetic reporting writes immediately.
- [ ] Phases 2 and 3 cover account ownership, explicit mapping and a single reservation policy. Include 03.11 through 03.14. Test two scheduling processes, an old browser tab, reversed reads and two sweeps one minute apart.
- [ ] Phases 4 and 5 cover export preparation, optional site feeds and ingestion. Include 05.8 and 05.9. Confirm manual selection survives refresh and return the actual sync interval.
- [ ] Phases 6 and 7 cover article-grounded creative quality and restartable work. Include 07.10 through 07.12. Stop on disk-full, preserve zero budget, and retry audit delivery without rendering again.
- [ ] Phases 8 and 9 cover measured reporting and release verification. Add 09.6. Repeat the 256-test baseline with deterministic DNS, then real isolated Redis, separate workers, Windows packaging, restore and browser checks. No real posting during automated tests.

The earlier notes below provide detail within each phase. Follow the priority order above.

## Scheduling detail for phase 3

- [ ] Add a failing regression test to `tests/autopilot-and-pools.test.ts`. Use one campaign, three unique URLs, daily budget 1 and account capacity 15. Expect one assignment. Current result is three.
- [ ] In `packages/integrations/src/autopilot-planner.ts`, track campaign capacity across all eligible accounts. Account for existing reservations and published pins in the chosen budget window. Decide and document the day boundary and timezone. Repeated runs must respect the remaining budget.
- [ ] Apply the account age limits from `scheduler.ts` in both the API and worker. Keep any stricter configured account limit. Add age-boundary tests and verify that a new account cannot take a sixth slot.
- [ ] Check the same destination on the same account against actual scheduled and published times. Cover 23h59m versus 24h, previously created future reservations, cancellations and repeated sweeps. Keep the cooldown separate from the first-pin delay.
- [ ] Make the API-triggered sweep and periodic worker safe when both run at once. Verify that the last available slot can be reserved only once and that a queue retry does not duplicate the job.
- [ ] Test manual scheduling and Publish Now against the same limits. Record the agreed minimum spacing for manual and automatic paths.

**Done when** the regression and boundary cases pass, a second sweep cannot exceed the budget, and the same limits hold in an isolated database and queue.

## 2. Verify publishing without sending a live pin

- [ ] Align API and worker public image handling. Test a local upload, a public HTTPS upload, an R2 path and an invalid URL. Confirm that a live-mode simulation blocks unusable assets before calling the publisher.
- [ ] Test pause, resume, failed Redis reads, worker restart, provider failures, retry and cancellation with a fake publisher. A pause-state lookup failure should defer work and surface the reason.
- [ ] Use a separate PostgreSQL database, Redis instance and temporary uploads folder. Run the remaining test files and a clean build there. Record any failures with reproduction steps.
- [ ] Walk through Garden Crafted using a saved article fixture. Generate three distinct 1000×1500 pins, review them, check the calendar, download the CSV, and verify the destination and UTM tags. Use sandbox credentials and confirm zero live sends.
- [ ] Verify session and ownership behavior, account isolation, token renewal, and test-only login settings before release.

## 3. Rebuild and verify the Windows package

- [ ] Keep the failed ZIP and the current working directory intact. Build a fresh, versioned archive from clean outputs with no personal environment files, database data, tokens or logs.
- [ ] Check archive integrity, extract to a new path with spaces and compare contents against the expected manifest. Verify API readiness, dashboard login, local rendering, dry-run queue, stop, restart and persistence on a clean Windows setup.
- [ ] Record the final archive size, checksum, tested revision and test results. Distribute only the verified archive.

## Ongoing project notes

After each work session append the date, changed files, decisions, tests, results and remaining issues to `AUDIT_LOG.md`. Update this checklist and the next task. Preserve historical reports. Record only configuration names and sanitized examples.
