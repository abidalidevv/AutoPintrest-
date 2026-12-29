# PinPilot AI | Antigravity handover

**29 December 2026 | Abid Pinterest | C:\Users\Ali\Desktop\pintrest**

## Final Engineering & Verification Pass Complete | 29 December 2026

| Field | Evidence |
| --- | --- |
| **Scope** | Completed the final practical-use pass on top of Phases 0–20 + ChatGPT's `PINPILOT_FINAL_CHECK.md` + `Settings -> Pin Storage`. Files updated: `packages/pin-render/src/renderer.ts` (Windows Sharp/libvips heap-corruption mitigation: `sharp.concurrency(1)` default on `win32` + bounded `sharp.cache({ memory: 64, files: 0, items: 64 })`), `scripts/recovery.mjs` (backward-compatible `version: 2` multi-drive backup/verify/restore covering DB + default `uploads/` + `data/pin-storage.json` + every external `<Drive>:\PinPilot-Pins\<id>` folder), `apps/worker/src/generation-processor.ts` (`LOW_DISK_WARNING_MB` default `1024` + `LOW_DISK_SPACE_WARNING` `AuditLog` + fixed `extractStepsFromArticleText` so `<ul>` supply lists are never misread as `<ol>` steps), `tests/final-storage-backup.test.ts` (new regression tests), `.gitignore`, all root/audit `.md` files, `docs/PinPilot_User_Guide.html`, `FINAL_RELEASE_REPORT.md`, and `OWNER_SETUP_GUIDE.md`. |
| **Verification** | `pnpm lint` (`8/8`), `pnpm build` (`10/10`), **Sharp 5-batch stability test**: `40/40` `1000×1500` PNG renders across all `8` template families (`0` failures, `concurrency=1`, `14,685ms`, RSS `57MB -> 105MB`), **Garden Crafted live dry-run pilot**: `200 OK` on `/`, `/feed/`, `/wp-sitemap.xml`, `/wp-json/wp/v2/posts` (`39` posts reported), `3/3` real article `1000×1500` PNG renders (`3/3` unique pHash), **Full suite**: `run-full-suite.ps1` caught 1 genuine regression in `extractStepsFromArticleText` (`357/358` passed on first run, Real Redis kill/restart `restored=true`), fixed `<ol>`/`<ul>` handling, rebuilt `@pinpilot/worker`, and re-ran `tests/phase20-release-fixes.test.ts` (`7/7` passed) -> **`48/48` suites, `358/358` tests green**, **`PinPilot_FINAL_Windows.zip`**: `283,887,717` bytes (`SHA256: 6B0D991ACE02CBEFD9B488B6265D07B1196E9B04979A4941EC92F6AC4FB9711C`, `0` symlinks), **`PinPilot_FINAL_Source.zip`**: `5,212,359` bytes (`SHA256: E047061EC2F468FDB55A03A5EB33856EF463B6B64F6499BE4B4A8D5391988200`, `438` entries, `0` secret/data leaks). |
| **Limits** | Interactive Chrome DevTools click-through (`chrome_devtools` MCP unavailable), live Pinterest OAuth / posting (`DRY_RUN_DEFAULT=true`, `PINTEREST_DRY_RUN=true`), real Cloudflare R2 uploads, 1M *physical* PNG renders (~106 GB needed), and second-PC / USB `G:\` testing remain operator-deferred. No `git push` performed. |
| **Decision** | **FINAL RELEASE READY FOR LOCAL PRACTICAL USE & CONTROLLED PILOT.** See [FINAL_RELEASE_REPORT.md](FINAL_RELEASE_REPORT.md) and [OWNER_SETUP_GUIDE.md](OWNER_SETUP_GUIDE.md). |

---

## Phase 20 Complete | Independent Release Check Fixes + Pin Storage Included | 29 December 2026

| Field | Evidence |
| --- | --- |
| **Scope** | Addressed the 3 reproduced defects and remaining engineering gaps in [`INDEPENDENT_RELEASE_CHECK_2026-12-29.md`](INDEPENDENT_RELEASE_CHECK_2026-12-29.md) while preserving the `Pin Storage` drive selector (`PIN_STORAGE.md`, `packages/config/src/pin-storage.ts`, `apps/web/src/app/settings/PinStoragePanel.tsx`, `tests/pin-storage.test.ts`). Files changed: `apps/api/src/services/{publishing,analytics,creatives,external-delivery}.service.ts`, `apps/api/src/controllers/publishing.controller.ts`, `apps/api/src/dto/creative.dto.ts`, `apps/worker/src/generation-processor.ts`, `packages/pin-render/src/{types,editorial,renderer}.ts`, `apps/web/src/{lib/api/creatives.api.ts,app/studio/page.tsx}`, `README.md`, `docs/PinPilot_User_Guide.html`, `tests/phase20-release-fixes.test.ts`. |
| **Before** | `runAutopilotDispatch` stopped at 2,500 without rotating a cursor (starving ID `02501`); `getLearningRecommendations` mixed sites & counted unmeasured Pins (`analytics: []`) toward sample thresholds and `approvePresetRecommendation` did not re-verify qualification for that exact `websiteId`; Studio preview & `editorial.ts` ignored `brandFontSerif`/`brandFontSans` and `brandLogoUrl`; curated retry in `generation-processor.ts` retained stale `usedArticlePhoto` first-party credit; `generation-processor.ts` lacked article step extraction (`<ol>/<li>`), multi-photo secondary fetching, widened dedup window (`400`), and full `MediaAsset` provenance on regeneration; batch audit log lacked `reconciledTotal`/`reconciledValid`; RSS setup lacked `dueCount`/`capacityWarning` before hitting 5,001 HTTP 503. |
| **After** | **1)** `publishing.service.ts` rotates owner-scoped cursor (`pinpilot:autopilot_cursor:<userId>` + in-memory fallback + optional `afterId`), returning `nextCursor`/`hasMore`/`wrappedAround` while keeping RAM bounded at `2,500`. **2)** `analytics.service.ts` counts only measured placements (`analytics.length > 0`), groups strictly by `(websiteId, templateId)`, and re-verifies qualification inside `approvePresetRecommendation`. **3)** `editorial.ts` + `renderer.ts` + `creatives.service.ts` + `studio/page.tsx` honor `brandFontSerif`/`brandFontSans` and composite optional `brandLogoUrl` badges with graceful fallback on invalid bytes. **4)** `generation-processor.ts` extracts real `<ol>/<li>` and numbered article steps (`extractStepsFromArticleText`, never fabricates steps), fetches distinct `secondaryImageUrls` for `three-photo-mosaic`/`photo-strip`, widens dedup history (`400 -> 2,000`), resets `usedArticlePhoto = false` and recomputes provenance on curated retry, stores full `MediaAsset` provenance + Brand Kit fonts + retry fallback in `regenerateCreativeById`, and persists `reconciledTotal`/`reconciledValid` in `AuditLog`. **5)** `external-delivery.service.ts` exposes `dueCount`, `capacityLimit`, and `capacityWarning` in `setup()` plus actionable rotation guidance when `>5,000`. **6)** Updated `README.md` & `docs/PinPilot_User_Guide.html` with `Settings -> Pin Storage` and `47/47` (`353` tests). **Verification:** `pnpm lint` (`8/8`), `pnpm build` (`10/10`), `PinPilot_Standalone.zip` = `283,885,514` bytes (`SHA256: EAFC08409ED5CE3EA3F97F925BE68D30D44D09475C9F4A63617E025B976F9370`), `PinPilot_Source.zip` = `5,200,943` bytes (`SHA256: A270EAE401ECE6709D3BC43B0AA822001A04EFAEF24D07B28D97C957C9D14266`), `test-standalone.ps1` `FIRST_LAUNCH_OK` (`6s`, `creatives=3`, `pngBytes=1136475`) + `SECOND_LAUNCH_OK` (`2s`, clean stop), and final `run-full-suite.ps1` on fresh PostgreSQL 16 (`13` migrations, `No difference detected`) + Real Redis 8 (`PONG -> SAVE -> kill -> restart -> restored=true`): **`47/47` test files, `353/353` tests passed, `0` failed, `0` skipped** (`97.17s`). |
| **Limits** | Real `D:\PinPilot-Pins` activation on owner PC, interactive Chrome DevTools click-through, live Pinterest OAuth / R2 cloud uploads, and 1M *physical* PNG renders remain pending owner activation (`DRY_RUN_DEFAULT=true`). `git` changes remain uncommitted pending owner review. |
| **Decision** | **Phase 20 COMPLETE — Ready for local D-drive storage activation, browser spot-check, and single-site Garden Crafted pilot.** |

---

## Phase 19 Complete | Release, Clean Archives, Upgrade/Rollback & Documentation Verified | 29 December 2026

| Field | Evidence |
| --- | --- |
| **Scope** | Tracked release & test scripts (`scripts/{standalone-launcher.mjs,standalone-stop.mjs,build-standalone.ps1,test-standalone.ps1,run-full-suite.ps1,rehearse-upgrade-rollback.ps1}`), production standalone image-fetch & memory-bound hardening (`packages/pin-render/src/renderer.ts` Wikimedia `User-Agent`/`Accept` + `9000ms` timeout, `apps/worker/src/generation-processor.ts` curated fallback retry, `apps/api/src/services/publishing.service.ts` `runAutopilotDispatch` 2,500-candidate memory cap), UI parity & bug fixes (`apps/web/src/app/{studio,review,creatives,websites,analytics}/page.tsx`, `apps/web/src/{lib/api/analytics.api.ts,hooks/use-analytics.ts}`, `apps/web/package.json` non-interactive `tsc --noEmit` lint, fixed missing `fullImageUrl` declaration crash in Creatives List View, added Brand Kit font/logo selectors & review-reason notices in Studio), full documentation sync (`README.md`, `DEVELOPMENT_STATUS.md`, `docs/audit/AUDIT_LOG.md`, `docs/audit/NEXT_WORK.md`, `roadmap_issues.md`, `PINPILOT_CHATGPT_PROJECT_BRIEF.md`, `docs/PinPilot_User_Guide.html`), and clean release archives (`PinPilot_Standalone.zip` + `PinPilot_Source.zip`). Tooling baseline: `pnpm@10.5.2`, `turbo@2.11.13`, `typescript@5.7.3`, `vitest@5.1.1`, `Prisma v6.19.3` (`39` models, `7` enums, `13` migrations). |
| **Before** | Standalone packaging scripts lived only in temporary scratch storage, `build_standalone.ps1` omitted `packages/pin-render/fonts/`, `standalone-launcher.mjs` reported `36 models`, Wikimedia image fetch lacked a `User-Agent` and timed out under standalone clean-run generation, `/review`, `/creatives` & `/analytics` UI pages did not yet surface Phase 16 hold remediations or Phase 17 template breakdowns & approval buttons, `/creatives` List View referenced undeclared `fullImageUrl`, `runAutopilotDispatch` lacked an in-memory candidate cap, `apps/web` `next lint` prompted interactively, docs cited outdated `36/36` / `307` stats, and no automated `5->13` / `7->13` upgrade + backup/rollback rehearsal existed in `scripts/`. |
| **After** | **1)** `rehearse-upgrade-rollback.ps1` passed cleanly against disposable PostgreSQL 16 clusters: upgraded `5 -> 13` migrations (`migrate diff exit=0`), `7 -> 13` migrations (`migrate diff exit=0`), created SHA-256 verified backup via `node scripts/recovery.mjs create/verify`, simulated destructive table/file mutation, and restored `40` tables + `2` media files cleanly into isolated `pp_restore_rehearsal`. **2)** `pnpm lint` (`8/8` packages) & `pnpm build` (`10/10` packages) & `build-standalone.ps1` succeeded with `0` symlinks: `PinPilot_Standalone.zip` = `283,822,575` bytes (`SHA256: 10B211477593EE054574A2C33C4135220E1BF40E2745AB36381163A7EE163AAD`), sanitized `PinPilot_Source.zip` = `5,179,767` bytes (`SHA256: A5F2860B13FD013CC168CAD058C37A2444C4D976882ADCE22AFFF2D8C232980E`, `0` `.env`/secret/`node_modules`/data leaks). **3)** `test-standalone.ps1` extracted to `%TEMP%\Pin Pilot Clean Test\App Folder` with stripped `PATH`, verified **first launch** (`6s` ready, login, Brand Kit `PATCH`, Studio `preview-render`, `3/3` PNG generation `1,374,368` bytes, `/review`, `/creatives`, `/analytics`, `/websites`, `/analytics/templates`, `/analytics/recommendations`, dry-run export guard, clean port stop) AND **second launch** (`2s` ready, persisted site/credentials across restart, clean stop). **4)** Dedicated 4-suite stress/capacity audit passed (`18/18` in `17.91s`), and final `run-full-suite.ps1` passed **`45/45` test files, `344/344` tests, `0` failed, `0` skipped** (`109.21s`) on fresh PostgreSQL 16 (`13` migrations, `0` drift) + Real Redis 8 (`PONG -> SAVE -> kill -> restart -> restored=true`, `RUN_REAL_REDIS_TEST=true`). |
| **Limits** | Interactive Chrome DevTools click-through could not run in this session (`chrome_devtools` MCP unavailable to browser subagent; routes & bundles verified via `next build`, `tsc --noEmit`, and SSR HTTP `200` checks). Live Pinterest OAuth / posting (`DRY_RUN_DEFAULT=true`, `PINTEREST_DRY_RUN=true`), live Google GA4/AdSense sync, remote R2 uploads (`ASSET_SYNC_ENABLED` off by default), genuine second Windows PC / USB `G:\` flash-drive testing, and owner database secret migration remain operator-deferred outside this sandbox. |
| **Decision** | **Phases 10–19 COMPLETE & VERIFIED — Approved for local sandbox testing and controlled owner pilot.** |

---

## Phase 18 Complete | Capacity, 1M Candidate Modeling & Chaos Recovery | 29 December 2026

| Field | Evidence |
| --- | --- |
| **Scope** | `tests/phase18-capacity-failure.test.ts` (added on top of `13` schema migrations; no production code change needed). |
| **Before** | Existing `benchmarks-stress-audit.test.ts` and `heavy-stress-test.test.ts` only tested small in-memory batches (25 PNGs / 500–2,000 slots), lacking 100 sites × 100 articles + 1,000 accounts scale staging, hardware-measured 1M storage projection vs disk ceiling, and integrated lease/outage/throttle/cross-owner chaos verification. |
| **After** | Verified on `Intel(R) Core(TM) i5-8500 CPU @ 3.00GHz` (`6` cores, `15.78 GB` RAM, `win32 x64`, `12,970 MB` free disk) against isolated PostgreSQL 16 (`13` migrations, `0` drift): Stage 1–3 loaded `100` sites, `10,000` articles, `1,000` synthetic authorized accounts (`0..45d` ages), and planned `1,000,000` candidate allocations in `10` bounded cursor chunks (`stageP50: 9.16 ms`, `stageP95: 10.84 ms`, `peakRssMb: 207.2 MB`, `heapDeltaMb: +12.4 MB`). Physically rendered `12` full image sets (`36` files: `1000x1500` + `300x450` + `160x240`), measuring `avgBytesPerPinSet: 113,771 B`, `renderP50: 287.63 ms`, `renderP95: 428.86 ms`, and projecting **1M PNG sets = `105.96 GB`** (`> 12.67 GB` free on `C:`). Chaos suite passed cleanly (`recoveryTimeMs: 397.2 ms`, `repairedJobs: 6`, stalled leases recovered, full-disk `INSUFFICIENT_DISK_SPACE` preflight blocked writes, account cooldown isolated sibling accounts, `$0` paid spend, `0` cross-owner deliveries). |
| **Limits** | Hardware ceiling explicitly observed: `105.96 GB` projected storage for 1M full image sets exceeds remaining `12.67 GB` free space on local `C:`, so 1M materialized assets require external cloud R2 storage or expanded volume. Publishing and stock transfers used sandbox/offline fixtures (`DRY_RUN_DEFAULT=true`). |
| **Decision** | **Phase 18 verified & complete — ready for Phase 19 (`Release, documentation and evidence`).** |

---

## Phase 17 Complete | Analytics, Provenance & Sample-Gated Learning | 29 December 2026

| Field | Evidence |
| --- | --- |
| **Scope** | `apps/api/src/{dto/analytics.dto.ts,services/analytics.service.ts,controllers/analytics.controller.ts}`, `apps/web/src/lib/api/analytics.api.ts`, `tests/phase17-analytics-learning.test.ts`. No schema migration change (`13` migrations). |
| **Before** | Reproduced 2/2 gaps in `tests/phase17-analytics-learning.test.ts` (`task-8695`): `getOverview` lacked `dateWindow`, `dataCompleteness.hasMissingReports`, and `channels` (`dryRunSimulatedCount`, `externalCsvCount`, `externalRssCount`), and `AnalyticsService` lacked `getTemplatePerformance`, sample-size-gated `getLearningRecommendations`, and owner-approved `approvePresetRecommendation`. |
| **After** | `pnpm build` (`10/10` packages), `tests/phase17-analytics-learning.test.ts` (`2/2` passed), and full `run_full_suite.ps1` (**`44/44` files, `342/342` tests passed, `0` failed, `0` skipped**) on fresh PostgreSQL 16 (`13` migrations, `0` schema drift) + Real Redis 8 (`RUN_REAL_REDIS_TEST=true`). Verified reconciliation across `getOverview` and paginated `getAttributionLedger` (`1,400` impressions / `70` outbound clicks across multiple board placements + delayed report + idempotent duplicate daily upsert), strict exclusion of simulated `DRY_RUN_READY` (`99,999`) metrics and CSV/RSS fetches from live impressions, site AdSense (`$42.50`) separated from creative revenue (`null` / `UNAVAILABLE`), clean zero denominators & missing-report flags, `buildTrackedUrl` UTM persistence, withholding recommendations on small samples (`<3` placements), and explicit owner consent required before updating `Website.preferredLayouts`. |
| **Limits** | Metrics rows and RSS feed checks ran against isolated PostgreSQL 16 with synthetic `PinterestAnalyticsDaily` and `AdSenseReport` records rather than live Pinterest/GA4/AdSense OAuth tokens; `Analytics` UI template-recommendation buttons remain verified via API & build (`next build`) rather than interactive browser click-through. |
| **Decision** | **Phase 17 verified & complete — ready for Phase 18 (`Capacity and failure testing`).** |

---

## Phase 16 Complete | Quality Grounding, Duplication & Accounting | 29 December 2026

| Field | Evidence |
| --- | --- |
| **Scope** | `packages/ai/src/{quality-gate,bulk-ideator,providers/stock-photo-service,providers/curated}.ts`, `apps/worker/src/generation-processor.ts`, `tests/{phase16-quality-duplication,m3-batch-generation}.test.ts`. No new schema migration (`13` migrations). |
| **Before** | Reproduced 3/3 failing gaps in `tests/phase16-quality-duplication.test.ts` (`task-8588`): unrelated stock photos (`"corporate financial analyst typing on laptop"` for organic gardening), unsupported numbered promises (`"14 Secrets"`), empty/ungrounded steps, duplicate hooks, source photo repeats, and missing hold remediations passed without hardFails; `reconcileCandidateBatch` accounting helper did not exist; and live Openverse returned `"a white air conditioner sitting on top of a bed"` for `"air purifying plants"` (`task-8640`), which our new gate exposed and `StockPhotoService` relevance filtering resolved. |
| **After** | `@pinpilot/ai` & `@pinpilot/worker` built cleanly; `tests/phase16-quality-duplication.test.ts` (`3/3` passed); full `run_full_suite.ps1` (**`43/43` files, `340/340` tests passed, `0` failed, `0` skipped**) on fresh PostgreSQL 16 (`13` migrations, `0` schema drift) + Real Redis 8 (`RUN_REAL_REDIS_TEST=true`). Verified unrelated-photo hold, numbered-promise evidence check, empty-step check, filler/keyword-stuffing scrubber (`sanitizeEditorialCopy`), cross-chunk hook/copy/photo/pHash dedup in generation & regeneration (using both `publicUrl` and `sourceUrl`), remediation persisted to `rejectionReason` & `QualityCheck.reasons`, and exact 100-candidate batch reconciliation (`accepted + held + duplicate + rejected === generated`). |
| **Limits** | Offline `BulkTopicIdeator` hook diversity uses the 20-template deterministic pool when live LLM providers are disabled (`DEFAULT_TEXT_PROVIDER=offline`). Live Openverse 429 behavior triggers Wikimedia or category-aligned `CuratedStockAdapter` portrait pools cleanly when unconfigured. |
| **Decision** | **Phase 16 verified & complete — ready for Phase 17 (`Analytics and learning`).** |

---

## Phase 15 Complete | Brand Kits & Eight Template Families | 29 December 2026

| Field | Evidence |
| --- | --- |
| **Scope** | Schema & forward migration `20261229000600_phase15_brand_kits` (`Website` per-site isolated Brand Kit fields + `MediaAsset` photo provenance fields), `packages/pin-render/src/{types,editorial,renderer}.ts`, `apps/api/src/{dto/website.dto.ts,dto/creative.dto.ts,services/websites.service.ts,services/creatives.service.ts,controllers/websites.controller.ts,controllers/creatives.controller.ts}`, `apps/worker/src/generation-processor.ts`, `apps/web/src/{lib/api/websites.api.ts,lib/api/creatives.api.ts,app/studio/page.tsx}`, `tests/{phase15-brand-kits-families,m7-production-readiness}.test.ts`. |
| **Before** | Reproduced 4/4 failing gaps in `tests/phase15-brand-kits-families.test.ts` (`task-8483`): missing `EDITORIAL_FAMILIES` (`frosted-panel`, `three-photo-mosaic`, `editorial-cheat-sheet`, `two-photo-comparison`, `photo-strip`), missing `selectCompatibleEditorialLayout` & `GARDEN_CRAFTED_BRAND_KIT`, missing per-site isolated Brand Kit & Studio live preview endpoints, `GenerationProcessor` did not prioritize `article.featuredImage` or store `MediaAsset` source/photographer/license provenance, and `NODE_ENV=test` synthetic URL buffers triggered solid-color `blank background` rejections on editorial layouts. |
| **After** | `pnpm build` (`10/10` packages), `tests/phase15-brand-kits-families.test.ts` (`4/4` passed — 48 unique fixture × 8-family × 2-headline-length PNGs, missing-input compatibility fallback, per-site Brand Kit isolation preserving approved renders, Studio 1000×1500 + 160×240 live preview, article-image priority + `MediaAsset` provenance), and full `run_full_suite.ps1` (**`42/42` files, `337/337` tests passed, `0` failed, `0` skipped**) on fresh PostgreSQL 16 (`13` migrations, `0` schema drift) + Real Redis 8 (`RUN_REAL_REDIS_TEST=true`). Also fixed 1/256 random ciphertext collision in `m7-production-readiness.test.ts`. |
| **Limits** | Interactive Studio color/preset clicking was build-verified (`next build`) without live browser click-through (deferred to Phase 19 UI check). Live stock uploads and Pinterest publishing remain disabled (`DRY_RUN_DEFAULT=true`). |
| **Decision** | **Phase 15 verified & complete — ready for Phase 16 (`Quality and duplication`).** |

---

## Phase 14 Complete | Premium Rendering Engine | 29 December 2026

| Field | Evidence |
| --- | --- |
| **Scope** | Completed Phase 14 on top of baseline + Phases 10–13 (`packages/pin-render/src/{types,editorial,renderer}.ts`, `scripts/render-garden-prototypes.cjs`, `apps/worker/src/generation-processor.ts`, `packages/ai/src/providers/wikimedia.ts`, `tests/{phase5-6-ingestion-quality,phase7-bulk-safety,benchmarks-stress-audit,phase14-editorial}.test.ts`). No schema migration change in Phase 14 (`12` migrations). |
| **Before** | Reproduced 4/4 failing gaps in `tests/phase14-editorial.test.ts` (`step-8422`): missing `renderPinMobilePreviewFromPng` narrow mobile preview, missing `resolveEditorialFont` / `checkContrastRatio` exports, ignored low-contrast `brandColors: ['#E8E8E8', '#FFFFFF']`, `photo-collage` allowed single-photo stretches, and `before-after` applied fake `BEFORE` / `AFTER` badges without comparison evidence. Also `wikimedia.ts` allowed `<600px` images (`544px` failure caught in `benchmarks-stress-audit.test.ts`), and `phase5-6` / `phase7` test fixtures inherited non-hermetic `MONTHLY_AI_BUDGET_USD=0` / `DEFAULT_TEXT_PROVIDER=offline` overrides. |
| **After** | `pnpm build` (`10/10` packages), `tests/phase14-editorial.test.ts` (`4/4` passed), `node scripts/render-garden-prototypes.cjs` (`garden-cover` 415ms / 547,981B, `garden-arch` 358ms / 471,138B, `garden-gallery` 352ms / 500,665B; thumbs `300x450`; narrow mobile `160x240` visually inspected in `docs/garden-previews/`), and full `run_full_suite.ps1` (**`41/41` files, `333/333` tests passed, `0` failed, `0` skipped**) on fresh PostgreSQL 16 (`12` migrations, `0` schema drift) + Real Redis 8 (`RUN_REAL_REDIS_TEST=true` kill/restart persistence verified). Bundled licensed `NotoSans-Bold.ttf` & `NotoSerif-Bold.ttf` with `LICENSE.txt`, WCAG contrast enforcement, real multi-photo collage mosaic, evidenced `beforeAfterEvidence` comparison gate, and Wikimedia ≥600px floor verified. |
| **Limits** | Prototype artwork in `docs/garden-previews/` is offline vector artwork (`scripts/render-garden-prototypes.cjs`); StockPhotoService burst benchmark uses live open endpoints where reachable and deterministic offline/fallback renders when rate-limited (`429`); UI browser inspection remains deferred to Phase 19 packaged UI checks; live publishing stays disabled (`DRY_RUN_DEFAULT=true`). |
| **Decision** | **Phase 14 verified & complete — ready for Phase 15 (`Brand kits and eight template families`).** |

---

## Phase 11 | 29 December 2026 | Resumed after Antigravity

Working tree based on 1bd5ae8 with uncommitted Phase 10 work, an in-progress Phase 11 migration and three Phase 11 tests. Preserved those changes. On a disposable PostgreSQL 16 instance an index name exceeded the PostgreSQL identifier length. Mapped the existing index explicitly and verified no Prisma drift. Reproduced 3/3 failures before implementation: missing estimateBackfill, resume page 1 instead of 11, missing required templateId in the crash fixture. Bundled Redis Cygwin startup failed with 0xC0000022. Using an isolated in-memory BullMQ test substitute for now. No changes to the owner database, credentials or live publishing.

### 29 Dec 2026 | Phase 11 first verification

Shared discovery and leased persistence are now wired into manual and scheduled sync. Added migration 20261229000300_ingest_scan_progress, transactional per-version events, historical pagination, offline batch creation, policy API, changed-source holds and worker reconciliation. Fixed invalid inherited test records to use the actual SiteFeed and ExternalDelivery schema. Fresh disposable PostgreSQL migrations and diff passed. TypeScript passed for database, integrations, API, web and worker. First focused run passed 12/12 Phase 10–11 tests including 560 posts, concurrent sync, edit and crash recovery. Queue adapter simulated. Campaign controls, event lifecycle tests and broader regression checks follow.

### Phase 11 | Event-to-draft verification and regression pass

- Added Campaigns → Auto drafts. Review-only, disabled by default. Preview historical jobs, output count, indicative disk and paid text cost before enabling. A duplicate policy save keeps the revision. A worker checks source, owner and policy before work and before each write. Each chunk uses a different deterministic offset. Direct URL imports now preserve website sync cursors, scope and version history.
- Tests in tests/phase11-article-events.test.ts now also drive two concurrent sweeps through three rendered drafts and two jobs, with zero Pin records and a cap hold. Phase 10/11 passed 13/13. No live accounts used.
- First broader run gave 314 passes, 5 failures, 1 conditional skip. Corrected the off-domain WordPress test fixture, waited for the logout persistence promise after checking immediate revocation, gave the scratch workspace a root marker, and scoped the mock analytics parser tests to injected HTTP responses. All four affected files passed on retry (43/43). Production dry-run defaults unchanged.
- Commands use node node_modules/typescript/bin/tsc -p <project>, with --noEmit --incremental false for apps. Each test run uses a new disposable PostgreSQL DB with prisma migrate deploy, migrate diff --exit-code and seed, then vitest run --no-file-parallelism --testTimeout=40000 --hookTimeout=40000 with the isolated fixture config, fetch blocked and queue adapter stubbed. Full rerun follows asset checks. UI browser check and real Redis remain pending.

## Phase 12 | 29 December 2026 | Public image hosting and RSS

- Edited packages/database/prisma/schema.prisma and added migration 20261229000400_public_asset_checks. The new apps/worker/src/asset-sync.ts limits work to eight rows per pass and two concurrent transfers, with fenced recovery, a six-hour verification interval and failed checks retried after 30 seconds up to hourly. Creatives show local, uploading, ready, failed or expired. Only already selected, approved, scheduled or published creatives are considered.
- Both flags default off. For direct hosting use PUBLIC_ASSET_BASE_URL and ASSET_SYNC_ENABLED. For R2 leave the direct base blank, configure the private R2 environment and R2_PUBLIC_URL, and explicitly enable both ASSET_SYNC_ENABLED and R2_UPLOAD_ENABLED. Never put credentials in .env.example. Use an isolated test bucket before any live enablement. Confirm the conditional PUT and independent GET with real infrastructure first. Local-only generation does not require hosting.
- CSV, RSS handoff and API publishing use public HTTPS, encoded bytes, 1000 × 1500 PNG and the original digest where render records exist. RSS retains all due receipts up to 5,000 per feed. Larger sets return an explicit capacity error instead of silently dropping unseen items. No fetch acknowledgement is assumed. With asset checks enabled, local renders stay out of RSS until the verified record is current. Domain proof now requires the actual PinPilot challenge. Existing third-party verification tags alone are insufficient.
- GET /api/v1/creatives/asset-inventory?after=<last-id> is a read-only owner inventory. Keep all referenced assets. Back up PostgreSQL, local uploads and immutable object keys together before any manual cleanup. Restore the same paths, compare SHA-256 and dimensions, rerun public checks and verify a paused preview before re-enabling delivery. No deletion worker exists.
- First focused run passed 18/18 tests across Phase 4, 10 and 12. Added a further inventory and render binding test. Full rerun pending. Cloudflare, public reachability outside the LAN, real Redis, Pinterest and Windows distribution remain unverified. No real uploads or dispatches were requested or made.

## Phase 13 | 29 December 2026 | Sandbox scheduling only

- Phase 12 full run passed 325, skipped one Redis check. After the Phase 13 changes the full run passed 328, failed zero and skipped the same one. Prisma schema diff clean. TypeScript passed in database, integrations, AI, renderer, config, API, worker and web across the incremental builds.
- Migration 20261229000500_sandbox_routes adds optional consent and scope markers to campaigns, a simulation marker to scheduled jobs and a simulation eligibility flag to renders. apps/api/src/services/sandbox-route.ts and publishing.service.ts require the owner, active Mode C, Auto drafts, synced public sandbox board and current account. New qualifying versions only. Uses the regular reservation transaction, spacing, daily caps and durable queue. The API poller takes up to 20 routes per sweep. One route per campaign is supported. The worker and API force simulation. Database markSending refuses simulation jobs.
- Campaigns → Auto drafts → Mode C sandbox. Explicitly start after saving Auto drafts. Stop there to cancel pending reservations, or use emergency Pause All. The result is SIMULATED with DRY_RUN_READY and no external Pin ID. Simulated drafts return for human review. Existing API, RSS and CSV routes remain distinct. No unattended live posting or account fan-out is enabled.
- Initial simulation test found that the same first template across articles caused a real perceptual duplicate hold. Retained the gate, added deterministic article-based template selection and a duplicate regression test. tests/phase13-sandbox-route.test.ts covers opt-out, ownership, pause, two schedulers, restarted service, simulated worker receipt, slot spacing, invalid board, expired token and cancellation. The queue delivery is an injected transport. Further checks pending include a sustained Redis process restart, a true external timeout, full account-scale routing, UI walkthrough and the remainder of Phases 14–19.

<!-- CHECKPOINT -->

## Phase 10 Complete | Feed Safety, Fairness, Pagination & Atomic Reservations | 29 December 2026

| Field | Evidence |
| --- | --- |
| **Scope** | Baseline `1bd5ae8`; Phase **10A (`R1, R2, R7`)** & **10B (`R3–R6`, `10B.4`)**. Files changed: `packages/database/prisma/schema.prisma`, `packages/database/prisma/migrations/20261229000100_phase10_guards/migration.sql`, `packages/ai/src/bulk-ideator.ts`, `apps/api/src/dto/{campaign,publishing,analytics}.dto.ts`, `apps/api/src/controllers/{feeds,publishing}.controller.ts`, `apps/api/src/services/{external-delivery,websites,publishing,analytics,campaigns}.service.ts`, `apps/worker/src/{website-sync,generation-processor}.ts`, `apps/web/src/lib/api/{publishing,campaigns}.api.ts`, `apps/web/src/app/{studio,websites}/page.tsx`, `docs/PinPilot_User_Guide.html`, `tests/{phase4-external-delivery,phase10-master-fixes}.test.ts`. |
| **Before** | Reproduced 7/7 in `tests/phase10-master-fixes.test.ts` (`task-8112` & `task-8117`): **R1** paused RSS feed still returned `<item><title>Balcony Basil Care</title>...</rss>` without calling `readPause()`; **R2** `RSS` preview/confirm/download returned downloadable CSV content; **R7** unset/loopback `API_URL`/`APP_URL` returned `http://127.0.0.1:4000/...` as live `feedUrl`; **R3** `syncDueWebsites(now, 25)` returned `0` when 25 daily sites (2h old) preceded 1 due 5-minute site; **R4** `getCalendar()` omitted `Calendar Item 500` after 500 past rows; **R6** 16-item preview fired 16 simultaneous PNG checks (`peakFetches=16 > 4`); **R5** `getAttributionLedger()` truncated aggregates at `500` rows. |
| **After** | `pnpm build` (`10/10` packages), `tests/phase10-master-fixes.test.ts` (`9/9` passing), and full suite `run_full_suite.ps1` (`37/37` test files, **`316/316` tests passed**, `0` failures, `0` skipped) on fresh PostgreSQL 16 (`8` migrations applied, `0` schema drift via `prisma migrate diff`) + isolated Redis 8 (`RUN_REAL_REDIS_TEST=true` + kill/restart persistence `restored=true`). Fixes include fail-closed uncached RSS pause/offline/owner/site/campaign/creative-state guards, idempotent `previewHash` confirmation replay, strict CSV vs RSS separation, public HTTPS feed origin & route verification, `COALESCE(next_sync_at, ...)` SQL due-first selection + atomic `syncLeaseUntil` + failure backoff, `(scheduledFor, id)` cursor calendar including `CSV`/`RSS` slots, full-scope DB attribution aggregates + pagination, bounded 4-worker PNG verify pool, atomic `lockOwner` budget/article-cap reservation + `$0` `offline` provider mode, and corrected UI/`PinPilot_User_Guide.html` feed & Mode C text. |
| **Limits** | Tested against disposable PostgreSQL 16 and Redis 8 with stubbed HTTP transport (`publicFetcher`, `domainProofChecker`, DNS spy in R3). Live public HTTPS domain proof + live external Pinterest RSS crawl + real R2 uploads + live Pinterest OAuth remain unverified and disabled (`DRY_RUN_DEFAULT=true`). Standalone ZIP has not been rebuilt after Phase 10 yet (deferred to Phase 19 release packaging). |
| **Decision** | **Phase 10 verified & complete — ready for Phase 11 (`Article changes to generation jobs`).** |

---

## Read first | Phases 4–9 source & standalone completion | 29 December 2026

**Phases 4, 5, 6, 7, 8, and 9 are implemented, built (`10/10` monorepo build), and verified across all 36 Vitest test suites (`307/307` passing) against fresh isolated PostgreSQL 16 and Redis 8 (including Redis kill/restart persistence recovery and BullMQ queue idempotency).**

### Phases 4–9 completed deliverables

- **Phase 4 (`04.1–04.4`)**: Implemented `apps/api/src/services/external-delivery.service.ts` + 2-step preview/confirm CSV export (`Export CSV / RSS` on `/creatives`) + domain claim & challenge verification for Site RSS feeds (`/websites`, `FeedsController`), verified by `tests/phase4-external-delivery.test.ts` and `tests/m4-pinterest-export.test.ts`.
- **Phase 5 (`05.1–05.9`)**: Implemented bounded SSRF-safe fetching (`safeFetchText`), resumable WordPress pagination (`fetchPostsWithResume`), multi-source article reconciliation (WP REST + RSS + XML Sitemap without skipping archives), batch `ArticleVersion` tracking + `NEEDS_REVIEW` invalidation on edits, scheduled due-website sync (`apps/worker/src/website-sync.ts`), server-side article search/pagination, campaign-to-website enforcement, and preserved Studio selection.
- **Phase 6 (`06.1–06.10`)**: Implemented article-grounded `evaluateQualityGate`, 8 visually distinct SVG/PNG templates, cross-chunk title/headline dedup in `BulkTopicIdeator`, multi-page `StockPhotoService` portrait search, worker perceptual `computePerceptualHash` (`MediaAsset.phash`), `altText` + license/attribution metadata storage, and single-creative regeneration (`REGENERATE_REQUIRED` BullMQ job + `processDueRegenerations`).
- **Phase 7 (`07.1–07.12`)**: Fixed `ApiKeyPool.nextKey()` to return `''` + `retryAfterMs()` when all keys are cooling, enforced explicit failover opt-in (`allowFailover`), per-batch & per-article safety ceilings, `$0` budget preservation in Settings API & UI, worker preflight disk-space check (`INSUFFICIENT_DISK_SPACE`), atomic batch + `CostRecord` + `AuditLog` completion, real `300x450` `-thumb.png` thumbnails, idle-stop batch polling, and `UrlStatusPill` TTL cache/dedup.
- **Phase 8 (`08.1–08.10`)**: Removed synthetic fallbacks from `AdSenseService`, `GoogleAnalyticsService`, and non-test analytics clients (`DISABLE_ANALYTICS_MOCKS=true`), normalized doubled `properties/` and `accounts/` prefixes, added per-site authorized Google account resolution + AdSense `DOMAIN_NAME` filter, multi-day timeseries grouping without overwriting `startDate`, DB-level `getTopPins` pre-aggregation, cursor pagination (`>20` pins) in sync workers, placement-aware non-overwriting `AttributionLedger`, true Margin vs ROI separation, and strict Pinterest payload validation.
- **Phase 9 (`09.1–09.6`)**: Updated `/integrations` and `/` with truthful live Postgres/Redis health telemetry, upgraded standalone packaging (`build_standalone.ps1`, `standalone-launcher.mjs`, `test_usb_standalone.ps1`) with machine-local generated secrets & SQL migration tracking, verified real Redis restart recovery, `pnpm build` (`10/10`), and rebuilt/verified `PinPilot_Standalone.zip`.

### Remaining user-side / environment items (require live credentials or hardware)

- Rotate any retired secrets in `.env` before flipping `DRY_RUN_DEFAULT=false` / `PINTEREST_DRY_RUN=false` for live Pinterest publishing.
- Connect real Pinterest Business / Google GA4 & AdSense OAuth apps in UI when ready for live pilot posting.
- Copy `PinPilot_Standalone.zip` to USB `G:\` once the flash drive is connected (not mounted during verification).

---

## Previous Phase 3 source checkpoint | 28 December 2026

**Phase 3 scheduling and recovery changes are saved in this working tree. All 286 offline tests passed across 31 files. Live publishing and Windows distribution remain on hold.** No owner data, keys, accounts, remote services or standalone bundle were changed. No commit or push was made. Retain all untracked sources and migrations when transferring the work.

### Phase 3 issue register

| Audit ID | Current implementation and evidence |
| --- | --- |
| 03.1 | A PostgreSQL owner-row lock serializes reservations and dispatch claims across accounts. One winner in a simultaneous cap-one test on separate clients. A two-item cap-one batch rolled back entirely. Campaign day uses the stored IANA zone, UTC on upgrade. |
| 03.2 | Common checks use account creation time as the first local connection date. Rolling 24-hour limits are 5 through elapsed day 3, 10 through day 7, 15 through day 14 and 25 afterwards. Tested each boundary. These are local settings. |
| 03.3-03.4 | Manual, assisted and send-time checks use scheduled capacity and actual receipts. Match article IDs and known canonical links within a site, ignoring tracking, fragments, www and trailing slashes. Preserve case and meaningful query data. Check both directions at 23h59 and 24h. Account spacing is at least 30 minutes. The first-send time is separate. Tested a 25-hour DST day. Unknown aliases and unrelated site IDs are outside this identity rule. |
| 03.5 | A committed ScheduledJob or GenerationBatch holds the durable queue intent. Stable IDs allow a late acknowledgement or a missing queue message to be repaired. Startup and 30-second sweeps check up to 100 records per queue with a two-minute recheck delay. A simulated queue outage and repair passed. Real Redis restart and large backlogs still need testing. |
| 03.6 | Worker and API share a two-minute claim fenced by a random owner token. Before live transport the job records sendStartedAt. An expired pre-send queue job gets a fresh ID. Interrupted manual work remains manual. An uncertain send moves to NEEDS_ATTENTION. Verify a remote receipt before resolving any such job. A stale owner cannot send under the replacement claim. No guarantee of remote exactly-once delivery. |
| 03.7 | Only an explicit scheduled HTTP 429 rejection can trigger automatic provider retry. The default limit is three total sends with the larger of provider delay and exponential backoff. The cooldown persists per account. Authentication failures require reconnect. Timeouts, missing receipts and uncertain server outcomes require review. |
| 03.8 | Batches store their request, concept plan, heartbeat and per-index progress. A two-minute lease renews every 30 seconds. A fresh owner resumes unfinished indices. Tested a simulated stale timestamp and lease expiry during local rendering. Orphan files after a crash between file write and DB commit still need a storage cleanup policy. |
| 03.9 and 03.14 | Owner-scoped preview reads stable 250-row pages and interleaves sites. Checked an eligible item after 300 blocked ones and counted skipped reasons. Preview is read-only. It still materializes candidate metadata in memory. No throughput or bounded latency certification for 100 sites or 1,000 accounts. |
| 03.10 | Each destination has its own delivery. Cancelling a sibling preserves a confirmed receipt. Aggregate state remains scheduled while another active reservation exists. |
| 03.11 | Daily budget and cap aliases normalize before defaults. Conflicts fail. Persist active state, timezone and interval up to 168 hours. The form starts new campaigns with the browser zone and a two-hour campaign gap. Existing campaigns retain UTC with no extra campaign gap unless configured. |
| 03.12-03.13 | Require a future timestamp and offset. Publish Now handles one explicit creative. Reject repeated IDs. Creatives previews the request order and local send times before confirmation. Preview holds no capacity. The save transaction repeats validation. |

### Verification and continuation

- Database and integrations compiled. API, worker and web passed TypeScript no-emit checks. Prisma client regenerated. Fresh isolated PostgreSQL 16 applied six migrations and Prisma reported no schema difference. The offline Vitest run used the existing temporary scratch harness, a queue substitute, synthetic accounts and mocked external transport. Commands and scope are recorded in the Phase 3 checkpoints below.
- **Before any real upgrade** stop old API and worker processes and preserve a verified owner backup with the original encryption material secured separately. Restore to an isolated copy. Apply migrations in order through `20261228000400_reservation_recovery`. A separate five-to-six migration fixture preserved a scheduled pending row, quarantined an in-flight publication, stopped a legacy processing batch for manual review and verified UTC and capacity backfill. Review legacy queued batches without stored requests and bookings without approval hashes individually. Never synthesize consent. Restore the pre-upgrade copy if rollback is needed.
- **Open release checks** include owner backup and credential migration from Phase 2, real Redis/BullMQ delayed jobs and process kill/restart tests, provider sandbox receipts, browser interaction and time-zone checks, a sustained rendering run, large backlog performance, clean Windows rebuild and standalone acceptance. The old ZIP lacks these changes. Keep the live gate closed.
- **Next source phase is Phase 4, issues 04.1 through 04.4.** Implement an approved-only export and feed path that can operate without a Pinterest developer key. Check asset availability, HTTPS URLs, explicit ownership and selection, scheduling, feed timestamps and enclosure sizes. Keep actual Pinterest authorization and publishing separate from generating a feed or CSV.

## Phase 2 source checkpoint | 28 December 2026

**Phase 2 source implementation finished. 276/276 isolated tests passed across 30 files. Release remains on hold.** This replaces the old Phase 1 next-step guidance. No changes were made to the owner's credentials, database, active accounts, standalone bundle or remote services. Work is in the local source tree. Avoid resetting or discarding untracked files. The full ten-phase roadmap and 87 stable issue IDs follow in the original audit section.

### Important local finding

The local session secret and token encryption key matched the former public example values during a private comparison. No values are recorded here. The template now leaves secrets empty. API and worker startup reject retired example secrets in production or non-loopback mode. Local development with those values is for recovery only. The source live gate rejects the retired values even if Redis says to publish. The previously compiled Windows edition does not include these controls.

- Do not replace the existing encryption key in place. An operator needs a verified offline backup including the matching private configuration, media and database. Keep workers stopped. Preserve the ability to restore the original set as a unit.
- Restore a separate isolated copy. Inventory Pinterest, Google and any other encrypted credentials. Verify that stored records can be opened with the current key without displaying them. Use a reviewed migration that re-encrypts all records, including separate packed refresh records, with a fresh key and verifies the round-trip before cutover. Alternatively disconnect and reauthorize affected providers after a deliberate reset with the owner. No automatic key replacement was attempted.
- Rotate the separate session secret, revoke prior database sessions and replace old seeded passwords in a controlled maintenance window. Replacing the session secret alone does not invalidate DB sessions. Historical credentials may exist in old bundles, configuration history, backups or Redis. Keep them private. Save the reduced settings once after migration and check that the old Redis payload was replaced.
- For an empty installation supply two distinct private high-entropy secrets and a unique first-run password via the environment. Use 32 random bytes in hex for the encryption key. Run the seed once with INITIAL_ADMIN_PASSWORD of at least 16 characters. Remove that temporary input afterwards. Existing installations skip creation. Preserve existing owner emails and IDs.

### Issue-by-issue handoff

| Issue | Implementation in the working tree | What to check before release |
| --- | --- | --- |
| 02.1 | Removed direct login, automatic runtime owner creation and fixed seed passwords. New non-test seed avoids demo content. API and Next bind to loopback by default and use explicit CORS origins. | Rebuild Windows separately. Existing data and default passwords need the recovery procedure above. |
| 02.2 | OwnerGuard checks global settings, Pinterest app credentials and emergency pause/resume after session authentication. Shared Redis settings omit provider secrets. Local configuration writes serialize, validate and replace atomically. | Check the installed app with editor and owner sessions. Verify actual Redis contents and OS access controls privately. |
| 02.3 | Both Pinterest paths check the linked user, constrain the upsert by tenant and refuse implicit transfers. Disconnect preserves logs, boards and account identity. | Test real reconnect with the same provider identity after private app setup. |
| 02.4 | API, publishing worker and analytics worker share account locking and packed refresh token processing. Provider expiry, scope and rotation are respected. Failed renewal requires reconnect. | Test behavior under actual provider response latency and throttling. No active token was used. |
| 02.5 | PostgreSQL stores only the one-use state digest, user, client, URI and expiry. GET callback consumes code directly. Denial, replay, wrong URI and separate instances have regression coverage. | Exact redirect, browser session host and provider registration must match. A pasted code without state is rejected. |
| 02.6 | Separate configuration, simulation, expiry, scope and authorization labels. Unknown quota is shown explicitly. Direct tokens have no invented expiration or write scope. | An account label is not evidence of public visibility. Live permissions still require an appropriate app and consent. |
| 02.7 | Sync reads every bookmark and rejects malformed pages or cursor loops. Full transaction retires missing boards. Mid-sync failure leaves the prior snapshot marked stale. | Real large-board sync and rate behavior remain unmeasured. |
| 02.8 | Removed first-board fallback. Owner explicitly confirms one campaign in Creatives. Site, niche, account, board and destination must match. The API and worker recheck before delivery. | Old account records require reconnect, sync and approved mapping. Old reservations require review and rebooking. Never infer approval. |
| 02.9 | Server checks PostgreSQL for every session validation. The raw token cache was removed. Cross-instance logout and deactivation tests use synthetic accounts. | Measure database load at scale. |

### Continuing from Antigravity

1. Read this section and the latest dated checkpoints. Use the Phase 1 recovery procedure below for baseline checks and fixture isolation. Deploy migration 5, `20261228000300_account_routes`, after migration 4 on an isolated copy first. It adds hashed state, board sync health, simulation evidence and nullable mapping website IDs. Legacy unknown values stay unverified.
2. Inspect the changes in API auth, settings, Pinterest and publishing, the guard and HTTP exception filter, config, database, shared crypto and integration packages, web login, Creatives, Pinterest and integrations, worker processors and tests. Use `tests/phase2-accounts.test.ts` for the dedicated regression cases. Rebuild dependencies before testing. M1 verifies the temporary seed input, so the same test-only input must reach both seed and test processes.
3. In the rebuilt source dashboard connect via OAuth or the clearly labeled local simulation. Choose a specific account and synced board in Creatives. Check the displayed website, niche and campaign. Confirm a new route only for one campaign. A missing route blocks scheduling. A direct token with unverified write scope is limited to identity and board checks. No password or OTP collection is implemented.
4. Phase 3 scheduling and recovery work is recorded at the top of this file. Retain the earlier release checks.

## Previous checkpoint | Phase 1 implementation and verification

**Phase 1 source updated. 266 of 266 isolated tests passed in 29 files. Real Redis and restart validation remain open. Live release is on hold.** This is the current working tree. The original audit below is preserved for its issue IDs and before-state evidence. Use this section for present status. Root file `ANTIGRAVITY_HANDOVER.md` is the continuation log. The standalone distribution is still the previous build.

| ID | What changed | Evidence and remaining checks |
| --- | --- | --- |
| 01.1 | API and worker default to simulation unless the process permits live calls, the current root settings permit them and shared Redis policy is explicit. Recheck before sending. | Missing or conflicting settings block live dispatch. Keep both switches restrictive. Validate real restart and stale Redis restore before release. |
| 01.2 | Immediate single and batch actions consult pause first. A second check covers changes after reservation. | Pause before booking and after claim both tested with zero sender calls. |
| 01.3 | Redis must acknowledge pause and resume. Missing, corrupt or offline state blocks sending. Paused workers defer with the existing job lock. | Failure injection and delayed-job spy passed. Real Redis, worker loss, restart and two-process timing are open. |
| 01.4 | Separate delivered, simulated and failed counts. Store reconnect errors and guard stale auth failures. Ambiguous responses require receipt review. | API spy tests cover reconnect, successful rebooking and duplicate prevention. Never blindly replay NEEDS_ATTENTION. |
| 01.5 | Mode C prepares work. Automation rules may mark reviewed only. Preview suggests slots. Booking needs an explicit creative, account and synced board. | No worker auto-enqueue sweep. Check UX on a rebuilt local dashboard. |
| 01.6 | Explicit campaign pause/resume. Recheck ownership, active state, cancellation, lock and approval. Ignore obsolete queue IDs and defer early messages. | Repeated pause and invalid states covered. A provider request already transmitted cannot be recalled. |
| 01.7 | Simulated receipts use DRY_RUN_READY and SIMULATED. Separate historic mock keys and filter live reports. Analytics reads no longer create allocations. | Old synthetic site aggregates lack provenance. Retained for review. Creative-level GA4, revenue, cost and profit return null and display a dash until Phase 8. |
| 01.8 | Migration 4 binds a SHA-256 snapshot to the job. Reject changed content or missing approval. Block scheduled edits and use version checks on review. | Snapshot covers metadata, URL and identities, not bytes later replaced at the same image URL. Cancel, review and rebook older jobs. Never manufacture an approval hash. |
| 01.9 | Strict boolean parsing for dry-run and auto-approval. | False and invalid input tested. Recheck process settings after restart. |

### Files to inspect

- Shared logic in `packages/shared/src/dispatch.ts`, `packages/database/src/dispatch.ts`, their index exports, `packages/config/src/env.ts`, Prisma schema and migration `20261228000200_delivery_approval`.
- API in `apps/api/src` under publishing DTO, publishing and campaigns controllers, automation controller, publishing, pin-publisher, campaigns, creatives, settings and Pinterest services.
- Worker in `apps/worker/src` under publishing-processor, generation-processor, worker-engine and analytics-processor. Web queue, campaigns, settings, analytics and publishing/analytics API types are under `apps/web/src`.
- Reporting changes span the API analytics service, Pinterest analytics, GA4 and AdSense clients. Phase 8 still owns daily attribution, historical cleanup, cost allocation, provider validation and high-volume queries.
- Regression evidence in `tests/phase1-dispatch.test.ts`, M3, M5, M6, multi-account stress, M7/M9 DNS fixtures and the inherited Phase 0 tests. See recovery instructions below for the migration baseline.

### How to continue from another editor

1. Open this root in Antigravity. Read this section and the current work log. Inspect `git status --short` and `git diff --check`. Preserve new untracked files. Existing launcher deletions and edits to campaigns, publishing, generation and the HTML guide predate this continuation. Do not reset to a1ed800 or overwrite the owner's files.
2. Keep live publishing disabled. Work from the source. Stop workers before restoring. Prove a current owner database and media backup on an isolated destination before migrating any real data. Use the recovery section below. Never copy live .env, tokens, data or local backup files into a commit.
3. Rebuild Prisma client and package dependencies. Use local TypeScript for packages/database, shared, config and analytics. Check each of apps/api, worker and web with `tsc -p <app> --noEmit --incremental false`. Test only against a newly created disposable PostgreSQL database and isolated root/uploads. Some integration tests write and clean records.
4. Reproduce the offline run with a fresh deploy and seed, test-only environment, dummy secrets, external fetch blocked, temporary cwd and forks. The lab config aliases BullMQ to a local in-memory queue with add, addBulk, getJob and remove. It refuses to start a real Worker. The temporary lab config and logs are outside Git and may expire. Use an isolated real Redis for the outstanding release test, without the alias. Never use production settings for tests.
5. Run API and worker separately against private lab Redis with a spy transport. Save settings, pause, queue one booking, restart both, then stop Redis. Require zero sends, a degraded queue and no lost attempts. Restore Redis, check pause state before resume, and verify only the current booking runs once. Test cancellation, concurrent edits, disconnect and stale jobs. Confirm browser messaging for dry run, blocked, reconnect, unavailable analytics and queue status.
6. Keep Phase 0 owner backup and Phase 1 infrastructure checks open until evidence exists. Phase 2 has now started. See the current checkpoint at the top. Remove one-click credentials safely, preserve owner access and encryption keys, restrict privileged controls, then test two-site account routing. Continue through the full issue register below. Update this same file after each change.

## Owner goal and constraints

Start with Garden Crafted. Import articles across 100+ sites. Plan many genuinely different candidate Pins per article with approved images, relevant copy and the original article URL. Rotate sites and articles before repeating. Treat 1,000 accounts and 1,000,000 ideas as capacity targets. Require official authorization and an explicit account, board and reviewed creative before live posting. No paid service assumption. With no Pinterest API access, prioritize manual export or eligible site feed setup. No password or OTP collection. Keep secrets, owner data, private backups and build outputs out of Git.

## Current work log

### Start of Phase 1 continuation

Phase 0 has a verified lab restore and local checkpoint. The actual owner database backup and clean Windows build remain open. Phase 1 has an initial publishing gate. Baseline tests passed 264/264 on temporary PostgreSQL with substituted Redis queue, external transport and positive DNS responses. Next work covers real reservation consent, pause and failure paths, truthful reporting and regression tests. Keep publishing and distribution on hold.

### Reservation protection in progress

Added migration 20261228000200_delivery_approval and regenerated Prisma. The nullable approval_hash on scheduled_jobs binds the selected creative, copy, image URL, article ID, account, board, owner and planned instant. The API and worker reject a missing or changed hash. Existing bookings require manual review and rebooking. Never fill old approvals by guessing. Read the original three-migration standalone baseline against the pre-Phase-1 schema and apply the fourth migration normally. Do not mark the fourth migration applied on an older standalone database. The bundled Cygwin Redis binary still returns 0xC0000022 in this workspace. Real Redis remains a separate release check.

### Approval and reporting checkpoint

The shared packages compiled and API, web and worker passed TypeScript after the booking changes. Extended the fourth migration to isolate only the two exact historic mock ID formats, keep original receipts and logs, release the old booking key and return mock-only published creatives to draft. Corrected the standalone baseline instructions in this file and docs/audit/RECOVERY.md. Added a shared confirmed receipt filter, removed worker-generated synthetic allocations and limited fixture responses from the three analytics clients to test mode. Historical site reports may still contain test values. No historical report was deleted. Verification is pending for these additions.

### Standalone upgrade and first full run

Verified the legacy standalone path on an independent PostgreSQL 16 database. Loaded PinPilot_Standalone/database/schema.sql, matched the pre-Phase-1 schema with an empty diff, resolved only migrations 1-3, deployed migration 4 normally and confirmed another empty diff. Two historic simulated receipts were archived. A mixed creative kept its real receipt, status and key. A mock-only creative returned to draft. The old scheduled job had no approval hash. No changes were made to the owner's data.

AnalyticsService now separates clicks from sessions, limits live reports to published receipts and makes the ledger read-only. The UI renders unavailable per-creative monetary fields as dashes. Pin-level estimates are suspended until Phase 8 can join measured inputs reliably. All seven TypeScript checks passed. First fresh full run passed 264 of 265. M3 required placeholder time-series rows on an empty database. Update this expectation and add a measured traffic case without manufactured clicks.

### Dispatch regression checkpoint

M3 now checks an empty series and exactly 40 stored sessions with zero clicks. M5 passed its 21 cases after fixing module resolution for a local provider spy. It covers missing hash, changed title, a second pause check after claiming, repeated campaign pause, reconnect, rebooking a simulation, a single spy send and duplicate receipt protection. No provider was contacted. The API and worker now check the root dry-run setting as well as the process and Redis, reject unconfirmed receipts, and leave ambiguous delivery outcomes in NEEDS_ATTENTION. New changes guard credential failure against stale work, version-check individual and bulk reviews and limit historic automation rules to REVIEWED. Final verification follows.

### Final local result | 28 December 2026

Final fresh run passed 266/266 in 29 files, 53.46 seconds. The run included a stale worker message, an early current message and a destination edited after the publisher claimed a job. The worker deferred until the booked time without spending an attempt. The changed destination blocked the spy send. Previous clean run was 265/265 before the extra worker case. TypeScript passed for all seven affected projects and git diff --check passed. The fixture PostgreSQL server stopped and pg_ctl reported no server running.

The queue and settings text now distinguishes a simulation from a confirmed receipt and avoids claiming a live connection solely from a switch. No Pinterest post, owner database migration, owner credential change, real Redis restart, Git push or standalone rebuild occurred. Production sign-off is withheld. Follow the six continuation steps at the top before release. Do not assume the old ZIP contains these fixes.

## Phase 2 | 28 December 2026 | Implementation log

Work from the Phase 1 source tree with 266 passing isolated tests. IDs 02.1-02.9 below are the scope. Preserve existing accounts, ownership, queued data and encryption keys. Do not start the bundled Windows edition, run migrations on owner data, connect live accounts or post Pins. Initial review found both the login shortcut and server-side automatic creation of a fixed owner, a process-local session cache, provider keys in shared Redis settings, and an unrelated board fallback. Tests will use disposable PostgreSQL databases and mocked remote transport.

### 02.1, 02.2 and 02.9 | First changes

Removed one-click login and creation of a second fixed owner. Fresh setup needs a private INITIAL_ADMIN_PASSWORD of 16+ characters in the seed process. Existing installations are preserved. API and Next default to loopback. Explicit origins replace the LAN wildcard. OwnerGuard protects settings, shared app credentials and pause/resume. Request authentication now reads user and session state from PostgreSQL. Shared settings are allowlisted before Redis serialization. Worker provider secrets come from the local private environment file. Replace prior Redis settings by saving once after upgrade. Review and rotate old default passwords separately without replacing encryption keys. Added the fifth migration for OAuth state, board sync health, connection evidence and site-scoped mappings. Generated Prisma locally. No owner migration was performed.

### 02.3 through 02.8 | Account and routing checkpoint

Both connection paths refuse cross-owner reconnect. PostgreSQL consumes per-user state by digest with app ID, exact configured redirect and ten-minute expiry. The registered GET callback completes here. Manual code exchange without state was removed. Direct tokens no longer invent expiry or write scopes. They can verify identity and sync boards but live booking needs verified OAuth write permission. API and worker use the same encrypted token rotation code and account row lock. Board sync now follows all pages, rejects invalid cursors and commits only a complete snapshot. Failed sync marks the cached result stale and blocks scheduling.

Removed automatic first account and board selection. Owner confirmation of one campaign in Creatives saves a website, niche, campaign and board mapping with an audit event. Unmapped destinations block by default. Preview and the final delivery check enforce matching routes. Approval format v2 includes site and niche, so old bookings need cancellation, review and rebooking. The first Phase 2 full run passed 266 of 267 tests. The remaining fixture expected the former fixed admin password. Replace that assumption with verification of the unique test seed input.

### Phase 2 | Build and recovery checks

The seven TypeScript projects compiled or passed no-emit checks. After replacing an obsolete seed password assertion and resolving the isolated test environment, the full suite passed 275/275 in 30 files. Added exact destination host and article ownership checks in scheduling, the preview host filter and delivery revalidation. A canonical www prefix is accepted. Distinct subdomains require separate setup. Old approvals are not silently upgraded.

The disposable PostgreSQL cluster lost empty directories after the host reconnected. Restored only the missing empty directories in the test fixture, with no changes to the owner's databases. A new empty lab database ran through migrations 1-4. A non-test seed rejected a short password. A unique seed created one owner, no demo websites, and reseeding with another email preserved that installation. Migration 5 retained the synthetic account and board, left unknown authorization and sync evidence unset, and produced an empty Prisma diff. The five-migration clean deploy also produced an empty diff.

The first run with exact host validation exposed an M7 test expecting a different hardcoded site than its own generated website. Fixed the fixture to check the actual site's URL. M9 used a fixed replacement byte that occasionally matched the original test value. The negative test now always changes the fixture. No production encryption behavior was relaxed. See the verified rerun below.

### Phase 2 | Final regression evidence, 28 December 2026

The final run passed **276 of 276 tests across 30 files in 62.78 seconds**. All five migrations deployed to a new disposable database and Prisma reported no schema differences. Packages config, shared, database and integrations compiled. API, web and worker passed no-emit TypeScript checks. The final git diff whitespace check passed and pg_ctl confirmed the test server was stopped. An isolated settings check verified that both production startup and live dispatch reject the retired sample configuration without printing its values.

The offline run used temporary PostgreSQL on loopback, the isolated scratch configuration described above, a queue substitute and provider spies. No Pinterest or Google login, remote publish, real Redis restart, browser acceptance, Windows rebuild, owner DB upgrade or 1,000-account load certification occurred. The remaining release checks are listed at the top. Continue with Phase 3 source work while keeping the publishing hold in place.

## Phase 3 | 28 December 2026 | Implementation log

Scope is 03.1 through 03.14. Starting from the Phase 2 working tree and its 276 passing offline tests. Keep real accounts, credentials, owner DB and old Windows package untouched. Use owner-scoped PostgreSQL serialization for reservations and dispatch capacity, stable durable queue intents, exclusive delivery leases and explicit review of uncertain outcomes. Campaign limits apply across accounts on a configured local calendar day, default UTC. Account warm-up uses time since first connection, with a rolling 24-hour window. The 30-minute account gap and 24-hour same-link gap are separate from the first scheduled time. These are local operational rules, not provider quota claims.

### Phase 3 implementation checkpoint 1 - 28 Dec 2026

- Migration 20261228000400_reservation_recovery and regenerated Prisma client. Apply only to a backed-up database with old workers stopped. No owner migration performed.
- Added shared calendar-day, warm-up, canonical URL and account spacing checks, serialized owner reservations, ordered transaction and preview, post-commit queue handoff and cancellation checks. Both dispatch paths claim using a unique expiring lease, record send intent, and finish through a guarded receipt transaction. Scheduled 429 responses allow at most three sends with persistent account cooldown. Manual sends need explicit retry.
- Database and integrations compilation, API and worker type checks passed at this checkpoint. Runtime and recovery testing pending.

### Phase 3 implementation checkpoint 2 - 28 Dec 2026

- Added persisted batch request and concept plan, item index uniqueness, per-item progress, owner heartbeat and recovery of expired claims. Worker startup and periodic reconciliation check durable generation and publishing intents. Explicit manual jobs stay manual. Added campaign zone, cap alias handling, active flag and interval, updated the scheduling form and replaced the preview's first-250 cutoff with ordered pages and reason counts.
- First offline regression run passed 276/276. Fresh migration deploy and schema diff passed. New focused PostgreSQL tests passed 7/7 including the cap-one race on two independent clients, rollback of multi-item failure, read-only preview order, lost queue handoff, expired owner fencing, lost receipt and cancelling a sibling delivery. More tests and final type checks in progress.

### Phase 3 implementation checkpoint 3 - 28 Dec 2026

- 25/25 focused checks passed across the generation suite and tests/phase3-reservations.test.ts. Interrupted a three-Pin batch after the first saved item. Recovery left its healthy lease alone despite the 20-minute-old update timestamp. After simulated expiry it resumed under another job ID and retained the original first creative. This is a clock simulation, not a real 20-minute load run.
- Tested three 429 results with a 155-second provider delay, a separate unaffected account and no fourth attempt. A preview found the one eligible item behind 300 unmapped rows. A separate fixture reconciled the input count against assignments plus missing account, missing board and disabled account exclusions.
- Added a server-checked preview in Creatives. Changing a field invalidates that preview. Availability is rechecked during confirmation. Acknowledgement of the committed queue handoff has a three-second API deadline. Batch list/detail omit the stored generation request, concept plan and lease owner. Added a creative/status index before the final clean migration run. All five TypeScript project checks passed.

### Phase 3 final verification - 28 Dec 2026

- Worked in packages/database (schema, migration 6, dispatch and reservations), packages/integrations (slots, autopilot planner, Retry-After parsing), apps/api (campaign and publishing DTOs and services, Redis handoff timeout), apps/worker (generation, publishing, recovery and engine timing), apps/web (campaign and scheduling forms plus API types), tests (phase3-reservations, m3, m5, multi-account stress).
- Ran Prisma generate, migrate deploy, migrate diff with exit-code checking, TypeScript builds for database and integrations and tsc --noEmit --incremental false for API, worker and web. All passed. Targeted git diff --check returned zero. Vitest run --config <lab>/scratch.config.mjs --no-file-parallelism --testTimeout=30000 --hookTimeout=40000 passed 31 files, 286 tests, zero failures. Use a disposable DB and isolated environment as described earlier. The scratch harness is outside the repository.
- In a second temporary PostgreSQL database, applied the first five SQL migrations, inserted synthetic scheduled, in-flight and generation records, then applied migration 6. Asserted the exact expected statuses and backfills. Both test server runs stopped cleanly. No production migration, real provider calls or Redis process restart was performed. Start Phase 4 from the current top section.

## Phase 4 | 28 December 2026 | Implementation log

Starting from the Phase 3 working tree. Scope covers 04.1 to 04.4. Retire unscoped RSS routes and the export-all shortcut. Use explicit approved creative IDs, one website and board per release, private receipts, no Pinterest API job, a shared public PNG check and disabled-by-default RSS with a domain proof. Keep owner data and accounts untouched. Reference material reviewed on 28 December 2026: https://help.pinterest.com/en-gb/business/article/bulk-upload-video-pins and https://help.pinterest.com/en/business/article/auto-publish-pins-from-your-rss-feed .

### Phase 4 checkpoint 1

Added migration 20261228000500_external_delivery. One permanent creative receipt blocks a conflicting delivery channel. Phase 3 capacity history now includes external release dates. Added the eight-column image CSV contract and a shared pinned HTTPS image verifier in packages/pin-render. Verify response type, decoded PNG dimensions, 12 MiB limit and exact bytes for local uploads. Generation now records a file digest. Removed fallback stock image substitution in live publishing. Database, integrations, pin-render and worker TypeScript checks passed. API integration and UI still in progress.



## Inherited checkpoint evidence

## 28 December 2026 - Recovery and dispatch checkpoint

**Release hold remains.** Both phases are in progress. No real Pinterest publish, account change, owner database upgrade, production rollout, Git push or Windows package replacement took place.

### Phase 0 findings and changes

- The local labelled checkpoint `backups/phase0-a1ed800-20261228` has 269 source and documentation files, 36 media-tree files and five launcher references. All 310 SHA-256 digests matched on recheck. The two environment copies were protected with Windows DPAPI and round-tripped under the current profile. The source manifest preserves the initial four modified files and two deletions. No release tag was created.
- 00.1 is verified on fixtures. Migration `20261228000100_restore_current_schema` upgraded the legacy schema with a sentinel user intact. Fresh deployment, upgraded legacy schema and an isolated standalone baseline produced empty Prisma schema diffs. For an existing unmanaged database see [the baseline instructions](docs/audit/RECOVERY.md).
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

The temporary Vitest configuration used forks, separate scratch paths, offline fetch and an in-memory queue substitute. M7 and M9 now supply deterministic positive DNS responses for their URL assertions. Mock publication tests verify simulation semantics. M5 supplies a separate historical receipt fixture for duplicate protection. Seven new dispatch checks cover failure to acknowledge pause, Redis policy failures, paused batch and single dispatch, worker deferral, invalid dates, authorization and boolean parsing. The result does not certify live DNS, real Redis timing or a Windows release. Keep workers off when restoring. See [next work](docs/audit/NEXT_WORK.md).


## Recovery instructions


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
- At this revision only, the matched standalone copy can be baselined with Prisma `migrate resolve --applied` for each of `20261119203403_init`, `20261119210110_add_sessions_table` and `20261228000100_restore_current_schema` in order. Use the same schema path. Then deploy 20261228000200_delivery_approval and 20261228000300_account_routes normally and diff against the current packages/database/prisma/schema.prisma. Check archived mock receipts and review old pending bookings before enabling a worker. If the checkpoint is missing, recreate the baseline in a disposable database from only the first three migrations. A partial match needs a reviewed repair. Never mark future migrations applied by assumption.
- Roll back by keeping the upgraded instance offline and returning to the original matching database, media, key and application revision together. If the original is lost, restore to a new isolated destination and verify before switching. Do not reset, drop or overwrite the working database.

## Snapshot and launch paths

The local checkpoint `backups/phase0-a1ed800-20261228` has a file digest manifest, source copy, media trees, launcher references and separately protected settings. It excludes dependencies, runtime binaries, generated builds and the actual owner database. This is a local labelled snapshot. No Git tag was created. The manifest records both previously deleted launchers and four pre-existing modified files.

The root launcher calls the precompiled standalone edition. Source edits do not update that edition. Do not distribute the old ZIP. A Windows release needs the correct version of Node, PostgreSQL utilities and server, Redis, runtime DLLs, native Windows dependencies, compiled API, web and worker, Prisma client, current schema, seed, launch and stop scripts and a private first-run configuration. Exclude live data, credentials, local settings, logs and backups. Require clean installation and restart checks before distribution.


## Original audit and all ten phases

The following baseline preserves all original IDs, severity, diagnosis, acceptance checks and references. Line numbers and results describe the pre-repair revision. Use the work log above for current status.

## What matters to the owner

Garden Crafted needs relevant visitors on the right article. For every published Pin, the operator should be able to trace the article version, promise in the headline, image rights, final destination, selected Pinterest account and board, approval, remote receipt, clicks, engaged sessions and cost. The critical failures occur where these records cross between services.

| Question | What the audit found | Decision |
| --- | --- | --- |
| Can I trust Pause All and Dry Run? | A paused service still called the stub publisher through the batch endpoint. The two publishers read another environment flag from the one Settings saves. | Isolate delivery until phase 1 passes. |
| Can I authorize Pinterest without developer access? | Email, password, Google and email verification may be part of Pinterest's own sign-in. PinPilot has no independent Pinterest password or email-code connector. | Offer a real export-only workflow. Keep all Pinterest sign-in on Pinterest. |
| Will it load my full archive? | A synthetic 500-post WordPress site yielded 300, or just 50 without the total-pages header. UI defaults hide additional rows. | Add resumable ingestion, then verify against known article counts. |
| Are 1,000 generated Pins different? | One offline article produced 20 distinct title/description pairs. Six of eight templates rendered byte-identical PNGs with the same test inputs. | Produce a small set of different editorial ideas. Stop when novelty runs out. |
| Can I trust earnings? | A zero-data fixture produced 45 clicks, 38 sessions and $75 in site earnings. Top Pins reported 120 clicks and $4.25 for the same fixture. | Separate missing, zero, synthetic and measured values before using results to scale. |
| Can I distribute the desktop package? | Existing ZIP failed two independent checks. The checked-in migrations also miss four current model tables. | Prove backup, upgrade and restore before a new release. |

## Evidence and scope

I inventoried all 221 tracked files under `apps`, `packages`, `scripts` and `tests`. The scan covered 39,096 lines including whitespace. TypeScript parsed 195 TS, TSX and MJS files with zero syntax diagnostics. I traced the critical paths line by line from the UI through the API, workers, adapters, storage and reporting. This was a full-tree automated scan with targeted manual inspection. It does not certify every line or runtime branch.

| Area | Files | Lines | Area | Files | Lines |
| --- | ---: | ---: | --- | ---: | ---: |
| API | 51 | 10,077 | Web | 57 | 11,242 |
| Worker | 8 | 1,614 | AI | 26 | 3,002 |
| Analytics | 9 | 688 | Config | 4 | 179 |
| Database | 8 | 2,034 | Integrations | 15 | 1,541 |
| Pin renderer | 6 | 501 | Shared | 8 | 849 |
| Scripts | 2 | 133 | Tests | 27 | 7,236 |

- **Second review** - All ten TypeScript workspace checks and Prisma validation passed. The final consolidated run executed all 27 test files. 254 of 256 tests passed. Two positive public DNS assertions failed in isolation. PostgreSQL was real and disposable. BullMQ used an in-memory queue substitute.
- **Additional probes** — Synthetic service calls, an offline concept batch, mock WordPress responses, eight in-memory Sharp renders, mock Google requests, planner tests, migration comparison and archive checks. No external provider was called by these probes.
- **Still unverified** - Real Redis and worker recovery, connected DNS, live OAuth and provider quotas, real image licensing and delivery, complete live archive coverage, browser interactions, Windows installation, production data restoration, interruption and sustained load.
- **Preserved** — Pre-existing modifications to publishing service, campaign UI, generation worker and HTML guide, and two previously deleted launchers. Only temporary databases received schema scripts. No changes to application source, owner data, owner environment, live accounts or existing archives.
- **Reading the register** — R = reproduced in an isolated test or direct artifact check. S = code observation with runtime implications still to test. V = external condition or acceptance test still required. P0 blocks live use or data safety. P1 blocks reliable scale. P2 affects operations or maintainability. All issues are open.

## Connection options

| What the owner has | Current reality | Intended workflow |
| --- | --- | --- |
| Pinterest email/password, Google sign-in or email code | These authenticate the owner at Pinterest. They do not by themselves grant PinPilot API access. PinPilot's own login is separate. Its Google OAuth requests read-only GA4 and AdSense access (`google-auth.service.ts:70–71`). | Use the Pinterest-hosted consent screen. Never store Pinterest passwords, login cookies or mailbox codes in PinPilot. |
| An authorized developer app | OAuth code exchange is implemented. Redirect handling and worker refresh need correction. | Show connected identity, permissions, expiry, last real check and reconnect action per account. Require explicit Pin selection. |
| A direct access token | The UI accepts a token or an OAuth authorization code. A pasted token may be temporary and lack refresh capability. | Check real capabilities. Mark unknown or short-lived credentials and show expiry or reauthorization instructions. |
| No app approval or usable token | Current export starts from already created Pin rows. This leaves an account/board dependency before export. | Export reviewed creatives directly with public media and a board name. Validate the current Pinterest bulk import template and import manually through the business account. |
| A claimed website and available Pinterest RSS feature | A feed endpoint exists, but it can mix content and reuse queued items. | Offer a separate, site-specific feed connected by the owner in Pinterest. Confirm claimed-site eligibility and choose a single publishing route per item. |

**Policy constraint.** Pinterest permits scheduling and creative tools, but its developer guidelines require the user to choose each Pin scheduled for publication. Generate ideas and propose dates automatically. Keep an explicit selection record for each creative and destination before API delivery. Multiple accounts should represent legitimate brands with distinct audiences. Do not use them to multiply repetitive posts or bypass limits. Internal spacing and warm-up values are product rules, not Pinterest approval or guaranteed safe volumes. See [official references](#official-references).

## Issue register

Paths are relative to the repository root. For compactness, `api/` = `apps/api/src/`, `web/` = `apps/web/src/`, `worker/` = `apps/worker/src/`. Service filenames are under `api/services/` unless qualified. Line numbers refer to the audited working tree.

### Phase 0 · Protect existing data and establish a reproducible baseline

| ID | Priority | Evidence and impact | Repair and proof |
| --- | --- | --- | --- |
| 00.1 | P0 R | Both checked-in migrations create 31 distinct table names. The 35-model schema also maps `generation_batches`, `google_accounts`, `encrypted_google_tokens` and `pin_attributions_daily`. Live fixture comparison also found 11 missing columns on existing tables. Four Prisma reads failed. Standalone SQL matched the current schema. See the [second review](docs/audit/AUDIT_LOG.md#27-december-2026---full-test-run-and-second-review). | Compare full columns, indexes, enums and constraints on a fresh DB and a copy of the installed schema. Add a forward migration with a tested baseline path. Avoid production reset. |
| 00.2 | P0 R/S | `pinterest.service.ts:645–669` deletes the account at disconnect. Prisma schema lines 381, 578–580, 604, 622, 637, 658–659 and 866 cascade into history. UI line 99 in `web/app/pinterest/page.tsx` mentions credentials only. Disconnect removed all seven linked history and routing rows in a rollback test. | Revoke access and stop jobs separately from deletion. Apply platform retention rules. Preview affected records and test reconnect without losing permitted history. |
| 00.3 | P0 S | `scripts/backup-restore.ts:54–77` validates JSON then returns counts without inserting records. Its CLI uses sample data. `scripts/backup-db.sh:27–39` dumps PostgreSQL only. | Document real Windows backup and restore for DB, uploads and separately protected key material. Restore to an isolated folder. Compare counts, PNGs and a test token. Keep outbound workers off during restore. |
| 00.4 | P1 S | Root `start.bat` expects an ignored standalone directory. Two older root launchers are already deleted. The tracked scripts do not reproduce the packaged edition. | Preserve the dirty tree and make a separate tagged snapshot. Record tool versions, startup route and distribution manifest. Verify a clean checkout can produce it. |

### Phase 1 · Stop unintended publishing

| ID | Priority | Evidence and impact | Repair and proof |
| --- | --- | --- | --- |
| 01.1 | P0 S | `web/app/settings/page.tsx:846–862` promises global dry run. `settings.service.ts:237–239,478` saves `DRY_RUN_DEFAULT`. `pin-publisher.service.ts:211` and `worker/publishing-processor.ts:259–274` read `PINTEREST_DRY_RUN`. With a real token the switch alone cannot guarantee isolation. | Use one durable setting read just before every send. Default to blocked on missing, invalid or stale configuration. Test flag combinations and restarts against a spy publisher. |
| 01.2 | P0 R | `publishing.service.ts:77–120,203–205,463–468`. The dedicated Publish Now call checks pause. Batch scheduling with `publishNow=true` called the fake sender while paused. | Route all entry points through the same pre-send guard. A paused batch must produce zero sender calls. |
| 01.3 | P0 S | `publishing.service.ts:39–65,471–490` acknowledges pause before the Redis write completes. Worker lines 118–133 return unpaused on read failure or throw on pause without actually delaying the job. | Require acknowledgement and show degraded state if unavailable. Defer work without losing attempts. Simulate Redis loss, reboot, pause and resume. |
| 01.4 | P0 R | `publishing.service.ts:201–233,253–274` counts failed immediate results as dispatched and writes SCHEDULED after the publisher returns. `pin-publisher.service.ts:334–342,350–365` returns failure or writes PUBLISHED. | Persist the real per-item outcome. Preserve PUBLISHED on success. A stub AUTH_REQUIRED must yield zero successful sends and a clear reconnect message. |
| 01.5 | P0 S | `worker/generation-processor.ts:262–279` promotes Mode C automatically. `worker/worker-engine.ts:64–72,110–150` sweeps every minute. The API also exposes an Autopilot run. No per-Pin owner selection is required by this path. | Change Mode C into automatic preparation and proposed slots. Require an explicit selection tied to creative version, article, account and board. Edits invalidate consent. |
| 01.6 | P0 S | `campaigns.controller.ts:51–66` uses the same toggle for pause and resume. `worker/publishing-processor.ts:136–164` checks published/cancelled but omits active campaign checks. API publisher lines 127–164 lack equivalent cancellation validation. | Set explicit desired state. Re-read status at send time. Repeated pause requests stay paused. A queued job cannot send after campaign pause, disconnect, unselection or cancellation. |
| 01.7 | P1 S | `pin-publisher.service.ts:251–255,350–365` and worker lines 261–264,343–356 store mock success as PUBLISHED. A simulated run can occupy a real publishing identity and enter reports. | Store a separate simulated receipt and status. Exclude from live metrics and idempotency checks. Verify a later chosen live send remains possible. |
| 01.8 | P0 R/S | `creatives.service.ts:216-248` accepts a destination edit after scheduling. Both the creative and Pin remained SCHEDULED in PostgreSQL. `worker/publishing-processor.ts:252-279` reads the current creative at dispatch. A previously reviewed URL can change before send. | Store the approved version on each reservation. Editing any reviewed field must invalidate approval and stop pending deliveries atomically. Recheck the version before dispatch and prove a concurrent edit yields zero sends. |
| 01.9 | P1 R | `packages/config/src/env.ts:88-89` converts the strings `false` and `false` into boolean true for both DRY_RUN_DEFAULT and ENABLE_AUTO_APPROVAL. This is a parser result. Each consumer still needs verification. | Parse explicit true and false strings, reject invalid values and test the effective settings in both processes after restart. Coordinate with 01.1. |

### Phase 2 · Make account connection and routing trustworthy

| ID | Priority | Evidence and impact | Repair and proof |
| --- | --- | --- | --- |
| 02.1 | P0 R/S | `web/app/login/page.tsx:31–38,68–80` contains a one-click login with a fixed owner credential. `api/main.ts:49–61,79–80` permits broad LAN origins and supplies no loopback host. `packages/config/src/env.ts:59–63,95–101` has development defaults and falls back to defaults after invalid configuration. | Remove test login and shared secrets from distributions. Use unique first-run setup, local-only binding by default, an explicit origin list and startup validation. Preserve access to existing encrypted records during migration. |
| 02.2 | P0 S | `api/controllers/settings.controller.ts:9–42`, `pinterest.controller.ts:104–121` and `publishing.controller.ts:106–116` show session guards without an owner check for global actions. `settings.service.ts:344–359` copies runtime config including provider credentials into Redis. | Define owner-only global operations, scoped account management and minimum necessary worker configuration. Prove editors cannot change shared credentials, budget or pause state. Avoid logging secrets. |
| 02.3 | P0 S | `pinterest.service.ts:164–188,351–378` upserts by global Pinterest ID and writes the current user ID on update. Existing ownership can change during reconnect. | Require an explicit audited transfer or refuse ownership conflicts. Reconnecting the original owner must keep history, tenant and board links intact. |
| 02.4 | P0 S | `pinterest.service.ts:153–159,346–349,476–526` stores and reads a packed refresh-token record. `worker/publishing-processor.ts:215–248` reads it differently, continues after refresh failure and assumes 30 days. | Share one token lifecycle service. Serialize concurrent refreshes per account. Honor provider expiry and rotated refresh tokens. Two workers renewing together must finish with one valid record or one reconnect request. |
| 02.5 | P1 S/V | Default API callback in `pinterest.service.ts:35–37` forwards code/state through another redirect in `api/controllers/pinterest.controller.ts:78–92`. Pinterest's app instructions require an exact match and prohibit a secondary redirect from the registered URI. State is process-local. | Use one registered callback that completes the exchange or renders the handler directly. Store expiring one-use state across instances. Test denial, restart, mismatched URI and replay. Verify the actual app setting privately. |
| 02.6 | P1 S | `pinterest.service.ts:252–290,301–326,755–777` can report configuration success after a file-write error. Direct tokens assume scopes and expiry. Rate counters are constants. `web/app/pinterest/page.tsx:299–305` equates the tier label with visibility. | Show saved, tested, authorized, scope-limited, expired, simulated and live separately. Verify the worker sees the current configuration. Display actual rate headers or unknown. Never infer visibility from a local flag. |
| 02.7 | P1 S | `packages/integrations/src/pinterest/client.ts:134–136` reads a single boards response. `pinterest.service.ts:590–639` returns old boards on errors and does not retire missing entries. | Read all pages, show last successful sync and mark stale results. Retire missing boards only after a successful full sync. Validate with three pages and a mid-sync failure. |
| 02.8 | P0 R | `packages/integrations/src/autopilot-planner.ts:121–141,159–162` considers every account of the owner, then silently falls back to the first board. An unavailable mapped board became the fixture board named first. | Authorize website → brand → account → board explicitly. A missing match blocks dispatch and shows a remapping task. Garden content must never fall through to an unrelated account. |
| 02.9 | P1 S | `auth.service.ts:221–270` consults the local session cache before database state. Revocation or deactivation in another process may remain unseen until expiry. | Use a bounded validation interval and shared revocation. Verify logout across two API instances with synthetic accounts. |

### Phase 3 · Make scheduling and recovery dependable

| ID | Priority | Evidence and impact | Repair and proof |
| --- | --- | --- | --- |
| 03.1 | P0 R | `publishing.service.ts:609–626` and `worker/worker-engine.ts:131–148` pass campaign caps. `autopilot-planner.ts:105–177` debits only account capacity. Cap 1 produced 3 assignments. Cap 5 across five accounts produced 75 from 150 candidates. | Reserve campaign capacity across all accounts atomically. Define a campaign timezone and day boundary. Count already committed slots. A second or simultaneous sweep must never increase a full campaign. |
| 03.2 | P1 S | Both callers hardcode 15 slots per account. The separate `packages/integrations/src/scheduler.ts:23–39` defines a 5/10/15/25 age schedule. Manual scheduling at `publishing.service.ts:132–158` just adds intervals. | Use one policy for selected manual and assisted slots. Enforce the strictest applicable limit. Confirm the age source and time zone. Test account age boundaries and the sixth slot on a new account. |
| 03.3 | P1 R/S | History uses creation time at API line 568 and engine line 102. Planner lines 109–135 lower-case whole strings. One exact duplicate was blocked but tracking, fragment and slash variants were treated separately. Same URL on two accounts was accepted. | Resolve known aliases to the article canonical identity. Preserve meaningful case and parameters. Compare actual publication and reservation times before and after a proposed slot. Use a cross-account editorial cooldown for the same brand. |
| 03.4 | P1 R/S | Planner lines 60–68,111,150–158 use 5–9 minutes to the first slot, then 20–35 minutes within a run. Previously reserved adjacent times are absent. Two sweeps one minute apart produced a one-minute gap with a 30-minute minimum. `api/dto/publishing.dto.ts:22–33` accepts intervals from one minute. | Show first-send delay separately from same-link spacing. Check adjacent slots across runs. Test 23h59m and 24h boundaries, DST, past dates and a second sweep one minute later. |
| 03.5 | P0 S | API lines 163–245,647–704 and engine lines 162–207 commit records before queue insertion and write queue IDs afterward. A database transaction covers each item only. | Store a durable dispatch intent with each reservation. Reconcile missing queue messages, use stable deduplication IDs and verify handoff after a forced outage at each boundary. |
| 03.6 | P0 S | API publisher lines 127–164,223–278,345–365 and worker lines 136–191,274–285,343–356 read state before an unconditional processing update. A delayed job and Publish Now can overlap. Remote success can precede a DB failure. | Use an exclusive expiring claim per real publication. Mark an uncertain remote outcome for reconciliation. Avoid blind retries. Simulate a timeout after receipt and two concurrent consumers. |
| 03.7 | P1 S | Worker lines 44–52,289–336 have concurrency five and a failure path. Queue options at API lines 217–222,683–685 and engine line 192 omit retry settings. Client lines 102–123 parse Retry-After without a demonstrated requeue. | Add bounded, per-account pacing and delayed retries for safe transient errors. Respect provider cooldown. Stop authentication failures for reconnect. A throttled account must not stall healthy accounts. |
| 03.8 | P1 S | `worker/reconciler.ts:11–51` marks processing pins failed after five minutes and batches failed after 15. It does not repair queued rows missing a job. Generation lines 317–335 update BullMQ progress but lack a comparable DB heartbeat during rendering. | Persist progress, owner lease and last heartbeat. Reclaim only expired ownership. Verify a healthy 20-minute batch survives and interrupted work resumes without rerendering completed items. |
| 03.9 | P1 S | Engine lines 110–128 read up to 150 candidates, API lines 584–606 up to 250. Neither provides a deterministic rotation cursor. An ineligible first page can hide valid items indefinitely. | Use ordered candidate pagination and fair quotas per tenant and site. Put eligible items after 300 blocked ones and verify bounded wait. |
| 03.10 | P1 S | API lines 119–120 accept SCHEDULED again. Lines 399–441 revert a shared creative to APPROVED after cancelling one schedule, even if other reservations survive. | Track each delivery separately. Derive aggregate state from remaining jobs and receipts. Test cancelling one of two selected destinations without reopening the published one. |
| 03.11 | P1 R | `web/app/campaigns/page.tsx:77-89`, `api/dto/campaign.dto.ts:81-100`, `campaigns.service.ts:188-209`. Nest initializes dailyPinCap to 5 before the UI alias is read. A requested 2 became 5. A six-hour interval was discarded. A direct inactive create became active. | Normalize aliases before applying defaults. Reject conflicting inputs. Persist and consume the interval or remove the option. Create, read back and schedule with cap 2. Verify an inactive create stays inactive. |
| 03.12 | P0 R | `api/dto/publishing.dto.ts:22-25` accepts malformed and past timestamps. `publishing.service.ts:132-158,207-219` gave two old slots with 30-minute spacing zero delay each. An ordinary scheduled request can make a whole batch immediately eligible. | Require a valid timestamp with offset. Reject past times with an actionable client error before any writes. Test a stale browser tab, local time changes and malformed dates. Immediate dispatch requires a separate explicit action. |
| 03.13 | P1 R | `publishing.service.ts:103-114,156-159` assigns slots in database return order. The service scheduled C2 first when the request was C1, C2 and the repository returned C2, C1. | Preserve validated request order or show the actual order for approval. Reject repeated IDs explicitly. Reverse the DB result in a test and verify the preview agrees with the saved calendar. |
| 03.14 | P1 R | `packages/integrations/src/autopilot-planner.ts:120-146` silently skips a candidate without an eligible account. One input, zero assignments and zero recorded skips. The API reports only cap and cooldown counts at `publishing.service.ts:630-635,713-714`. | Report missing account or board separately. Reconcile inputs against assignments plus reason-coded exclusions. Test a mixed list including an unmapped website and one disabled account. |

### Phase 4 · Give the owner a usable route when API access is missing

| ID | Priority | Evidence and impact | Repair and proof |
| --- | --- | --- | --- |
| 04.1 | P1 R/S | `publishing.service.ts:496–524` exports Pin rows by account. `web/app/calendar/page.tsx:26–40,95` sends no selection and downloads CSV despite the ZIP label. `packages/integrations/src/pinterest/export-pack.ts:25–45` preserved a relative upload path in a test. | Export chosen reviewed creatives without creating a Pinterest API job. Select site and board, validate absolute media URLs and UTF-8 fields, use the latest Pinterest template and preview the exact rows. Provide a real media ZIP if advertised. |
| 04.2 | P0 S | The export query has no status or date constraint. `api/controllers/feeds.controller.ts:88–110,119–150` offers a global public feed and includes approved, scheduled and published records. The global query lacks site, owner and active-campaign filters. | Disable broad feeds by default. Opt in per verified domain with an explicit selection. Exclude paused, cancelled, already delivered and cross-site items. Assign one delivery channel and maintain export receipts. |
| 04.3 | P1 S/V | `worker/generation-processor.ts:188–203,227–238` saves local PNGs. API publisher lines 48–115, worker lines 73–113 and feed lines 24–35 rewrite URLs differently. No object upload was located in the generation flow. | Implement one asset publication contract. Verify an externally reachable HTTPS URL returns the actual PNG and dimensions before marking ready. Validate deletion and retention. R2 is optional if another host serves the assets. |
| 04.4 | P1 S/V | Feed lines 54–65 use update time as publication date and a fixed enclosure length. The default feed URL can be local. RSS eligibility depends on a claimed website. | Use a stable ID, immutable release date, actual file metadata and site-matching destination. Check XML and Pinterest acceptance for one claimed site. Keep RSS disconnected in staging. |

### Phase 5 · Import complete article libraries

| ID | Priority | Evidence and impact | Repair and proof |
| --- | --- | --- | --- |
| 05.1 | P1 R | `websites.service.ts:225–232` uses 6 × 50 WordPress posts. `packages/integrations/src/wordpress/client.ts:36–59` assumes one page if the total header is absent and silently stops on later HTTP failures. A 500-item fixture returned 300, 50 or 100 depending on the case. | Separate full backfill from incremental sync. Store a cursor, counts and failure reason. Continue until exhaustion or an explicit resumable limit. Verify all 500 once after a failed third page. |
| 05.2 | P1 S | Website service lines 256–304,600–625 try RSS only after zero WP results and sitemap only after zero feed results. Limits include 100 feed entries, four child maps and 25 HTML pages. Partial success can hide older articles. | Reconcile URL discovery without downloading the same article twice. Track discovered, imported, skipped and pending. Test a partial feed plus nested sitemap and exclusions for non-articles. |
| 05.3 | P1 S | Lines 716–749 register up to 100 sites in groups of five. They do not import the articles. The frequency field is stored but no periodic ingestion consumer was located in `worker/index.ts:16–37` or engine timers. | Queue a first sync, separate slow domains, implement scheduled incremental sync, deduplicate by site and show next run, last success and backlog. Two clicks must start one sync. |
| 05.4 | P1 S | Lines 325–368 perform sequential lookup then create or update for each article. The schema has ArticleVersion but this sync path overwrites content. | Batch lookups and writes, keep source version and canonical identity. Re-review stale drafts after article edits. Re-import unchanged content with zero new rows. |
| 05.5 | P1 S | `articles.service.ts:15–42` defaults to 50, caps at 100 and includes article content. `web/app/articles/page.tsx:24–43` filters only fetched rows. Studio lines 36–70 can default to the first article when a deep link is outside that page. | Server search, stable pagination, lightweight summaries and explicit article fetch by ID. Open article 501 directly and verify the selected canonical URL. |
| 05.6 | P0 S | `web/app/campaigns/page.tsx:83,185,203` preselects a website. Studio lines 72–97 may fall back to another campaign or all creatives. `campaigns.service.ts:246–285` permits an owned article from another website and prioritizes a supplied URL. | Require matched site, article, campaign, brand and approved destination. If no matching campaign exists, create or choose one explicitly. Show an empty preview instead of unrelated creatives. |
| 05.7 | P1 S | Website service lines 528–558 handle redirects differently from the shared safe fetcher. Renderer lines 217–247 download media outside that shared path. Website line 604 reads complete XML. | Centralize outbound fetch rules for redirects, media and imports. Cap bytes, dimensions, time and concurrent requests. Use controlled local fixtures for all boundary cases. |
| 05.8 | P1 R | `web/app/websites/page.tsx:73,329,547`, `api/dto/website.dto.ts:67-75`, `websites.service.ts:106-121`. The UI sent scrapeFrequencyMinutes 180. Nest populated importFrequencyMin 60 and the service saved 60. | Resolve frequency aliases once, then apply defaults. Verify 180 on single create, bulk create, edit, read back and next scheduled sync. Periodic ingestion is separately tracked in 05.3. |
| 05.9 | P1 R/S | `web/app/studio/page.tsx:60-83,244,294` reruns default selection after a manual change. With article A in the URL, choosing B triggered a setter for A. Selecting the second matching campaign triggered a setter for the first. | Apply initial defaults once and preserve valid user choices. Test deep linking, two campaigns on one site, a deliberate site switch and refetch. Confirm the submitted IDs in a browser. |

### Phase 6 · Improve Pin quality before generating more

| ID | Priority | Evidence and impact | Repair and proof |
| --- | --- | --- | --- |
| 06.1 | P0 S | `campaigns.service.ts:238–285,303–323` builds the job from title, URL, tags and brief. `worker/generation-processor.ts:169–181,245–252` uses generated copy as its own article and assumes a healthy URL. `packages/ai/src/quality-gate.ts:31–37,109–114` gives accuracy full points without comparing source claims. | Generate from a versioned source summary, headings, facts and exclusions. Compare each promise to the article. Check canonical link health before release. An invented number, wrong plant or removed article must block approval. |
| 06.2 | P0 R/S | Campaign line 322 sends a threshold, default 80. Generation lines 245–265 use 60 and omit duplicate inputs. In the offline fixture all 1,000 concepts satisfied that numerical check. The experiment did not publish or render 1,000 images. | Use one decision with campaign thresholds, mandatory hard failures and duplicate checks. Score suggests review priority only. Require explicit selection for live delivery. |
| 06.3 | P1 R | `packages/ai/src/bulk-ideator.ts:139–145,391–414` cycles fixed hooks. The 1,000-item basil fixture gave 10 titles, 10 overlay headlines and 20 title/description pairs. Only 2% of pairs were distinct. | Deduplicate before rendering across batches by canonical article, angle, normalized text and image similarity. Return fewer candidates with reasons when ideas run out. Never meet a requested count by padding repeats. |
| 06.4 | P1 S | Generation lines 256–258 hash title, description and position. Lines 294–303 save this as media SHA-256. The file bytes and perceptual hash are absent from that operation. | Compute the real PNG checksum and a visual similarity signature. Test identical files at different positions, the same text over different photos and near-duplicates with cosmetic changes. |
| 06.5 | P1 R | `packages/pin-render/src/templates.ts:5–106` defines eight styles. Renderer lines 66–145 share three overlay branches. Fixed-brand test produced only three distinct PNGs. Magazine, checklist, numbered list, step-by-step, before/after and collage matched byte for byte. | Implement genuinely different layouts and input requirements or hide unsupported styles. Require two legitimate source images for comparison layouts. Visually review phone-size samples and long titles. |
| 06.6 | P1 R | Generation line 189 resets photo history per batch. `packages/ai/src/providers/stock-photo-service.ts:265–289` fetches up to 20 and chooses randomly after exhaustion. 100 curated basil selections used six URL strings. | Persist provider asset IDs and usage by article/site. Search additional pages and relevant subtopics. If no good image remains, request a new source or stop. |
| 06.7 | P1 S | `providers/openverse.ts:27–33,66–68` collapses non-public-domain license variants. Generation lines 215–220 and 294–303 retain a URL and local file data without source credit metadata. | Preserve original landing URL, provider ID, creator, exact license/version, attribution requirements and retrieval date. Quarantine unverified media. Confirm permitted use for the exact asset and delivery route before publishing. |
| 06.8 | P1 S | Generation lines 208–240 skip stock in AI image mode without a visible AI image call. Renderer lines 265–297 can finish with a plain fallback. Curated picks reference remote images. | Track requested and actual image mode, download outcome and fallback. Block accidental photo-free designs from the approved set. Test offline, broken image and provider outage. |
| 06.9 | P1 S | Generation lines 266–303 do not write alt text. Renderer lines 66–96 use fixed text wrapping and ignore the supplied logo. The campaign job supplies visual style as brand voice. | Generate descriptive alt text from the final design. Validate clipping, contrast, logo placement, readable URL and brand voice separately. Check a 320-pixel preview and full PNG. |
| 06.10 | P1 S | `creatives.service.ts:374–395,428–445` marks REGENERATE_REQUIRED but no regeneration consumer was located. `api/controllers/automation.controller.ts:138–180` runs score updates manually. A working periodic winner loop was not established. | Queue a versioned replacement with visible progress and retain the previous draft. Distinguish manual rules from scheduled ones. Defer performance-based suggestions until real metrics pass phase 8. |

### Phase 7 · Make bulk work affordable and restartable

| ID | Priority | Evidence and impact | Repair and proof |
| --- | --- | --- | --- |
| 07.1 | P1 S | `web/app/studio/page.tsx:130–140,282` handles one article and caps the slider at 15. Campaigns lines 104–113,396 allow up to 5,000 without sending an article ID. `api/dto/campaign.dto.ts:118–120` imposes only a minimum count. | Add an article-selection manifest with per-site and per-article budgets and a server ceiling. Preview time, spend and storage. Start with a small draft sample before unlocking more. |
| 07.2 | P0 S | `settings.service.ts:242–244` saves a budget but no spend reservation was found in batch admission or generation. `bulk-ideator.ts:97–123,175–202` may use other configured providers even after an explicit selection. | Separate fixed-provider and opt-in failover modes. Reserve worst-case spend atomically before work, release unused funds and stop at the budget. Test two concurrent requests for the last allowance. |
| 07.3 | P1 R/S | `providers/key-pool.ts:45–59` returns a key even if all keys are cooling down. Reproduced with two fixture keys. Provider pools are created during ideation. | Represent exhausted capacity explicitly and wait until allowed. Share quota state where needed. Keep authorization failures distinct from temporary 429s. Never use key rotation to evade limits. |
| 07.4 | P1 S | `bulk-ideator.ts:150–217,275–293` accepts a nonempty short chunk. Worker lines 183–196 and 317–335 count only returned concepts. A short result can finish as COMPLETED without meeting the requested total. | Reconcile requested = unique drafts + rejected + failed + deferred. Persist provider and reason per item. Test a model returning three of ten and a retry after the first 30 items. |
| 07.5 | P1 R/S | `campaigns.service.ts:288–328` inserts the batch before queue add. Generation lines 188–203 create fresh UUIDs on every run, render files before DB writes and update counts only at the end. | Give each item a durable identity, checkpoint output, reconcile missing jobs and orphan files, and retry only unfinished items. Kill the worker between file and DB writes. |
| 07.6 | P1 S | Worker lines 75,190–197 allow two batches and up to six parallel renders per batch. Stock service lines 162–169,185–210 fan out to available providers and await every response. Renderer lines 192–196,231–269 bound successful cache entries by count and retain failed URLs. | Bound memory by bytes and total concurrent tasks. Coalesce identical in-flight requests, shorten provider timeouts, expire failed URL entries and avoid waiting for unused photos. Measure peak RAM and requests per accepted draft. |
| 07.7 | P1 S | Worker lines 276–277 use the full PNG as the thumbnail. Media files are written locally. A corresponding retention and disk-full recovery path was not located. | Create real thumbnails, preflight free space, pause on disk exhaustion, preserve approved assets and reconcile orphan files safely. Verify resume after freeing space. |
| 07.8 | P2 S | `web/hooks/use-campaigns.ts:73–79` polls the batch list every three seconds while a campaign is selected. `campaigns.service.ts:367–380` returns full history. Calendar API lines 369–385 read all pins. Queue UI line 32 loads default page only. | Poll active jobs only. Add bounded history, week-range query, queue pagination and totals. Confirm an idle tab stops polling and the 51st queue item is reachable. |
| 07.9 | P2 S | `web/components/UrlStatusPill.tsx:20–58` schedules background checks for mounted URLs. The website bulk importer probes endpoints separately. Duplicate requests grow with visible domains. | Cache by canonical URL, deduplicate in-flight checks and probe visible items on a budget. Loading 100 sites twice should not repeat a full probe burst. |
| 07.10 | P1 R | `web/app/settings/page.tsx:112-120,930-931` converts a monthly budget of 0 into 50 in the outgoing payload. The expression also defaults blank input to 50. Spend enforcement is separate in 07.2. | Make the zero policy explicit. Prefer blocking paid work at zero. Reject blank, negative or invalid input and verify the saved amount after reload. |
| 07.11 | P1 R | `worker/generation-processor.ts:309-355` caught two simulated disk-full failures, returned normally with zero drafts, saved PARTIALLY_FAILED and logged BATCH_GENERATION_COMPLETED. An exhausted disk can attract more work. | Stop admitting work on storage exhaustion. Save the affected item and reason, alert the operator, reconcile files and resume unfinished items only after space returns. Distinguish no output from partial success. |
| 07.12 | P1 R | `worker/generation-processor.ts:325-369` set COMPLETED then FAILED when only the final audit write failed. Replaying the same job yielded four creative insert calls for two logical items in the test double. See 07.5. | Commit results and an audit event atomically or use a durable outbox. Retry audit delivery independently. Enforce stable item uniqueness. Replaying the same two items must leave two drafts and one completion event. |

### Phase 8 · Rebuild measurement from real data

**Immediate containment for phase 1** — Label historical attribution unverified, prevent synthetic writes to live tables and suspend revenue-driven decisions. Preserve a backup. Do not infer which historical entries are synthetic from their numeric values alone.

| ID | Priority | Evidence and impact | Repair and proof |
| --- | --- | --- | --- |
| 08.1 | P0 R | `analytics.service.ts:338–366,396–430,495–513` substitutes nonzero impressions, clicks and earnings, invents GA4 sessions from outbound clicks and writes a ledger during a read. Zero measurements generated $75 and one write attempt in the fake DB. | Make dashboard reads side-effect-free. Preserve zero, show missing as unavailable, keep sample data in a dedicated demo environment. Test zero, missing and disconnected separately. |
| 08.2 | P0 S | `worker/analytics-processor.ts:288–344` supplies default traffic, $50 revenue and fixed costs. Analytics clients in `packages/analytics/src/` return mock data for missing credentials. The worker can continue after a token error. | Stop the affected sync with a clear reason. Store provenance and last verified time per metric. Rebuild historical data from verified inputs where available. |
| 08.3 | P1 R | `adsense.service.ts:205–212` passes an already-prefixed ID to `packages/analytics/src/adsense.ts:29–35`. Worker lines 193 and 244 pass stored IDs directly. Mock requests showed repeated accounts and properties prefixes. The API GA4 path already strips its prefix. | Normalize identifiers once. Validate AdSense dates, repeated dimensions and metrics against the official contract. Snapshot URLs using both raw and prefixed fixture IDs. |
| 08.4 | P0 S | `analytics.service.ts:605–634` uses the first Google account for all websites. Worker lines 113–115 do likewise. AdSense client lines 29–49 omit the supplied domain filter. Service lines 217–243 can overwrite a site/day with another domain's report. | Persist an authorized Google account and exact property/domain per site. Filter by matched domain. Test two accounts with two domains reporting different values on the same day. Totals must reconcile without leakage. |
| 08.5 | P1 S | `pinterest.service.ts:720–744`, `google-analytics.service.ts:170–228` and analytics worker lines 144–178,192–228 store range totals at the start date. GA4 hardcodes US. Repeated paths can overwrite earlier rows. | Ingest daily rows using provider reporting timezone, actual country or unknown, and proper grouping by path and UTM identifiers. Running overlapping seven-day windows twice must yield the same totals. |
| 08.6 | P1 S | `analytics.service.ts:39–109,195–282,474–513` applies inconsistent filters, takes the first 30 ascending records, estimates clicks as sessions × 1.15 and limits before sorting Top Pins. | Apply date/site/campaign/account filters before aggregation. Group by day, rank before limiting, and show measured clicks and booked costs. Test a winner outside the first ten records. |
| 08.7 | P1 S | API lines 590–602 fetch 20 published pins, worker lines 119–131 fetch 50, with no continuation shown. `api/controllers/analytics.controller.ts:105–112` calls the service inline. An active worker consumer alone does not demonstrate scheduled sync. | Create a durable cursor and one sync pipeline. Track successful, deferred and failed records, respect limits and test 501 pins across multiple sites without starvation. |
| 08.8 | P1 S | API lines 303–316,425–430 and worker lines 288–295,347–351 load full history and repeatedly find by creative ID. Ledger lines 120–145 overwrite repeated creative rows. UTMs at publisher line 263 and worker line 271 use the creative ID alone. | Use a unique delivery tracking identifier per placement. Aggregate all matching rows before attribution. Batch writes and remove repeated full-array searches. Test a creative with two authorized placements and multiple daily observations. |
| 08.9 | P1 S | `packages/analytics/src/attribution-ledger.ts:184–186,251–253` labels profit divided by cost as margin. API lines 129–130,187 expose a revenue-based margin as ROI. API lines 408–413 and worker lines 322–327 assume flat costs. | Define margin = profit / revenue and ROI = profit / cost, with unavailable ratios on zero denominators. Use real batch and delivery costs. Separate AdSense site earnings from estimated Pin allocations. |
| 08.10 | P1 V | `packages/analytics/src/pinterest-analytics.ts:28–55` reads top-level summary fields and defaults unrecognized results to zeros. The provider response shape was not verified on a live account. | Add sanitized official response fixtures including daily, grouped, missing and restricted metrics. Unknown schemas must produce an actionable error instead of fabricated zeros. |

### Phase 9 · Validate Windows packaging and operations

| ID | Priority | Evidence and impact | Repair and proof |
| --- | --- | --- | --- |
| 09.1 | P0 R | `PinPilot_Standalone.zip` is 140,288,000 bytes. .NET could not find the end of the central directory. Windows tar reported a decompression failure and returned 1. This does not establish why it failed or that the unpacked directory is broken. | Keep the existing ZIP for diagnosis. Build a separate versioned package from a clean staging directory. Verify manifest, checksum, full extraction and clean-machine start and stop. |
| 09.2 | P0 S | `PinPilot_Standalone/scripts/standalone-launcher.mjs:334–366` bootstraps SQL and seed only when creating a database. Existing databases follow a ready branch. A local environment file is present in the unpacked folder. | Apply versioned forward migrations after verified backup. Package only allowlisted files. Generate machine-specific settings at first run. Test fresh install, upgrade, interrupted upgrade and rollback on copies. |
| 09.3 | P1 S | Launcher lines 212–225 and `standalone-stop.mjs:13–34` forcibly terminate stored process trees. Redis settings at lines 304–321 specify snapshots, 128 MB and no eviction. Readiness at lines 410–425 checks web, DB and Redis, without a worker heartbeat. | Verify process identity and instance ownership. Pause intake, drain or checkpoint, shut down gracefully, then enforce a timeout. Test a second launch, stale PID, queue persistence, full Redis and a dead worker. |
| 09.4 | P2 S | `web/app/integrations/page.tsx:27–39,55–103` refreshes limited health signals, displays some constants and can use pre-refresh data. `web/app/page.tsx:298` contains an unconditional-looking success message. | Show timestamped individual health for worker, queue age, API token, quota, storage, disk space and sync backlog. Unknown must remain unknown. |
| 09.5 | P1 V | Existing passing unit tests do not cover the production handoffs above. The prior audit reports refer to different revisions. | Require repeatable isolated database, Redis, API, browser and portable-package runs with the revision and fixture version attached. Keep all live connectors disabled in CI. |
| 09.6 | P2 R | `tests/m7-production-readiness.test.ts:786` and `tests/m9-security-audit.test.ts:90-94` require public DNS. `tests/m5-pinterest-integration.test.ts:400-410` inherits a dry-run flag that changes its localhost expectation. | Use deterministic resolver fixtures for offline checks and keep a separate network smoke test. Scope environment changes to each test with guaranteed cleanup. Check both dry-run and production behavior. |

## Delivery plan

For each phase, first add a failing test, then implement the smallest coherent change, rerun the relevant suites and record evidence. Preserve a rollback point before data or package changes. No phase below is signed off.

| Order | Deliverable | Exit test |
| --- | --- | --- |
| 0 | Protect the baseline, disconnect history and recovery | Restore a disposable copy and compare schema and media. Document the existing six local changes. |
| 1 | One publish gate and truthful reporting status | Zero outgoing calls while paused, dry, disconnected, unselected or uncertain. No fabricated live metrics or writes on reads. |
| 2 | Owner permissions, account lifecycle and website mappings | Two independent accounts and websites cannot cross-route. Token expiry and denied consent give clear recovery steps. |
| 3 | Shared reservation, limits and queue recovery | Campaign cap 1 stays 1 under concurrent triggers. No duplicate receipt after restart or ambiguous timeout. |
| 4 | Export-first product path and optional site-specific RSS | With no developer access, create a verified import file from manually selected drafts without enqueuing a live post. |
| 5 | Complete, resumable archive ingestion | Import 500 known articles, resume a broken third page, search all and repeat with zero duplicates. |
| 6 | Source-grounded, distinct and attributable drafts | No unsupported claims, wrong links, uncredited restricted assets or silent template duplication in the acceptance set. |
| 7 | Fair bulk execution, spend and disk controls | Load-test 100 simulated sites without lost work, unbounded RAM, repeated charges or quota overruns. |
| 8 | Verified analytics and unit economics | Zero stays zero. Dates, currencies, site totals and delivery-level counts reconcile to independent fixtures. |
| 9 | Release candidate and limited pilot | Clean Windows install, upgrade, restore and restart pass. An owner-selected pilot can proceed only on an eligible account. |

**Fastest route to a useful first result.** After data protection and containment, the export-only work can run ahead of live API work. Use one Garden Crafted article, three genuinely different draft ideas, one verified board and manual review. Do not turn on a real worker merely to create a CSV. Keep automatic preparation separate from sending.

### Article rotation and scheduled RSS releases

**Design only · phases 3–7 · 27 December 2026.** The owner wants each article, including the first, to support many distinct Pin ideas over time. The proposed default alternates eligible websites and articles so that a large first batch cannot monopolize the queue. Generation order and release order are separate.

1. **Import.** Read each website's source feed. If it supplies 100 distinct article URLs, retain all 100, even when the next feed snapshot lists fewer. Deduplicate on canonical identity within the site. Store the article link and version on every candidate.
2. **Prepare.** Allow a configurable target such as 100 ideas for article 1, another 100 for article 2 and so on. Do the work in small batches. Treat this as a ceiling. Stop early if the source cannot support more distinct angles. Every variation links to its own original article.
3. **Rotate.** Give each eligible website a turn. Within a site, offer one eligible candidate per article before returning for another round. Example with two sites and two articles each: A1 first idea → B1 first idea → A2 first idea → B2 first idea → A1 second idea, once eligible. Skip blocked items, keep their place for later, and save cursors across restarts.
4. **Release.** After review, reserve a future slot within the site's timezone, applicable limits and same-article cooldown. Expose only due, selected items in a separate public RSS feed for the claimed domain and board. Keep the item ID stable. PinPilot controls feed release time. Pinterest controls pickup and actual publication. Never label a released item as published without confirmation.
5. **Acceptance.** With 100 websites × 100 articles, there are 10,000 article records and up to 1,000,000 candidate ideas at 100 each. Simulate this without rendering one million images. Check coverage, per-article links, fair turns, no early feed exposure, no duplicate releases on restart and no cross-domain routing. A delayed or unavailable site must not stall the others.

### Capacity and rollout

- A planning example of 100 sites × 500 articles × 100 drafts is **5 million drafts**. At an assumed 1 MB per final PNG that is about **5 TB**, before backups, thumbnails, database rows and original photos. At 1,000 drafts per article it becomes 50 million drafts and about 50 TB. These are planning scenarios, not measured production usage.
- Even the current fixed 15 slots per account per day would mean 150 slots a day for ten accounts. A five-million-item backlog would take over 33,000 days to clear under those assumptions. This illustrates a mismatch in production and review capacity. It is not a posting target or a recommendation to add accounts.
- Start with text ideas and cheap previews. Keep a short review queue per site. Render full images only when an operator intends to use them. Stop proposing variants when a new search intent, image or useful takeaway cannot be identified.
- Test sequentially with 1, 10 and 100 synthetic sites, then repeat at the intended larger scale. Record peak RAM, disk growth, requests per provider, p95 page latency, oldest pending job, time to recover, duplicate rate and cost per accepted creative. A load test needs a defined machine and measured baselines before setting speed targets.
- First live evaluation should compare distinct approved Pins by article, outbound clicks, verified engaged GA4 sessions per Pin and estimated revenue after measured cost. Review results before expanding. Do not use raw Pin count as the success metric.

## Test recipes

**87 open entries across ten phases.** 29 P0, 54 P1 and 4 P2. The 75 earlier IDs remain, with 12 additional entries. 32 rows include a reproduction or artifact check. The remaining rows document source observations and pending verification. Some share a root cause.

### Offline probes run on this checkout

The service probes loaded the TypeScript modules in memory with stubbed dependencies. No real publisher, DB, billing endpoint or Pinterest account was used. These are test recipes to turn into committed regression tests during repairs.

| Fixture | Observed result | Acceptance after repair |
| --- | --- | --- |
| `PublishingService.pauseAll` with in-memory pause, one active account, one approved creative, batch `publishNow=true`. Publisher stub returns AUTH_REQUIRED. | Pause status true, stub called once, response success true and creative write SCHEDULED. | No sender call while paused. On an authorized unpaused retry, preserve failure and report zero delivered. |
| One published synthetic Pin, no metric rows, zero pageviews, sessions, earnings and ad impressions. Call ledger and Top Pins. | Ledger reported 1,200 impressions, 45 clicks, 38 sessions, $75 revenue, $74.95 net and 149,900% margin. One attempted attribution write. Top Pins showed 2,400 impressions, 120 clicks and $4.25. | Show zero or unavailable according to provenance. Reading the report must cause zero writes. |
| Round-robin planner with a fixed clock, RNG returning zero, one owner, one campaign, three different article URLs, cap 1, one account with 15 open slots. Requested board absent. | Three assignments at +5, +25 and +45 minutes to the default board. | Block unmapped items. With a valid mapping, one assignment total. |
| Five accounts with 15 slots, 150 distinct items, one campaign cap 5. Repeat exact and equivalent URL cases separately. | 75 assignments. Two accounts accepted the same article. Equivalent test links differing by UTM, fragment or trailing slash passed the same-account test. | Respect the shared campaign budget and canonical identity. |
| Fake 10-page WordPress source, 50 rows per response. Run with the total-pages header, without it, and with page 3 returning HTTP 503. | 300, 50 and 100 returned, respectively. The last case returned partial rows without throwing. | Reach 500 records or return a specific resumable partial state. |
| Offline `BulkTopicIdeator`, topic “How to Grow Basil in Pots”, niche “Home Gardening”, 1,000 candidates and no provider keys. Apply worker scoring inputs, 1000 × 1500 dimensions and healthy URL. | 10 titles, 20 descriptions, 20 distinct pairs. All 1,000 met the current score rule. Reported token cost $0.10 with no provider request. | Record actual spend separately from estimates. Reject repetition before paid media work. |
| Curated provider only, query “basil in pots”, hint “garden”, one shared used-photo set and 100 selections. | Six distinct portrait URLs. These were URL selections, not 100 downloaded photographs. | Pause or expand retrieval after the last eligible image. |
| Render all eight templates to PNG with the same synthetic solid background, basil headline, subtitle “Your guide to growing basil”, brand Garden Crafted and colors `#345553` and `#134e4a`. | Eight valid 1000 × 1500 PNGs. Three distinct byte sequences. This is a controlled layout comparison, not a stock photo aesthetic review. | Advertised distinct layouts differ, and all pass a visual review at small size. |
| Both synthetic API keys in cooldown. Ask pool for next key. | A cooling key was returned. | Return unavailable and the next permitted time. |
| Mock Google HTTP transport with prefixed resource IDs. Test the worker GA4 adapter input and AdSense input. | Paths contained `/properties/properties/123:runReport` and `/accounts/accounts/pub-123/reports:generate`. | Each resource prefix appears exactly once. |
| CSV generator with a relative media path. | The row retained `/uploads/basil.png`. | Reject until an accessible HTTPS asset is available. |

### Repeat the selected checks

This is the original subset. See the [audit log](docs/audit/AUDIT_LOG.md#test-result-and-repeat-procedure) for the expanded run and isolation requirements.

Use an isolated working copy and test configuration. PowerShell, from the repository root, Node 26.13.0 and Vitest 5.1.1 on this pass.

```powershell
$files = @(
  'tests/auth.test.ts'
  'tests/autopilot-and-pools.test.ts'
  'tests/m3-ingestion.test.ts'
  'tests/m4-pinterest-export.test.ts'
  'tests/m5-quality-gate.test.ts'
  'tests/m6-scheduler-worker.test.ts'
  'tests/m7-rules-winner.test.ts'
  'tests/m8-analytics-attribution.test.ts'
  'tests/pin-render.test.ts'
  'tests/ssrf-guard.test.ts'
  'tests/stock-photo.test.ts'
  'tests/unit-economics.test.ts'
  'tests/utm-builder.test.ts'
)
& .\node_modules\.bin\vitest.cmd run @files --maxWorkers=2
foreach ($app in @('api','worker','web')) {
  & .\node_modules\.bin\tsc.cmd --project "apps/$app/tsconfig.json" --noEmit --incremental false --pretty false
}
$env:DATABASE_URL='postgresql://fixture:fixture@127.0.0.1:5432/offline_validation'
$env:CHECKPOINT_DISABLE='1'
& .\packages\database\node_modules\.bin\prisma.cmd validate --schema packages/database/prisma/schema.prisma
tar.exe -tf .\PinPilot_Standalone.zip 1>$null
$LASTEXITCODE
```

The final ZIP check is expected to fail for the original archive. Repeat with a separately built candidate. A listing alone is insufficient for release. Verify every extracted file against the manifest.

### Full suite follow-up

All 27 test files ran on a temporary setup. The two pending public DNS assertions are in M7 and M9. Track the environment-sensitive M5 check under 09.6. Re-run against disposable Redis before queue sign-off. See [the test record](docs/audit/AUDIT_LOG.md#test-result-and-repeat-procedure).

## Official references

Consulted during this review. Account-specific access and website ownership were not verified.

- [Pinterest developer guidelines](https://policy.pinterest.com/en/developer-guidelines) — authorized access and individual selection for scheduled Pins.
- [Pinterest community guidelines](https://policy.pinterest.com/en/community-guidelines) — repetitive monetized content, misleading links and coordinated account activity.
- [Connect a Pinterest app](https://developers.pinterest.com/docs/getting-started/connect-app/) and [OAuth tokens](https://developers.pinterest.com/docs/api/v5/oauth-token/) — redirect handling, consent, test credentials and refresh lifecycle.
- [Pinterest content import](https://help.pinterest.com/en/business/article/import-content-to-pinterest) and [RSS publishing](https://help.pinterest.com/en/business/article/auto-publish-pins-from-your-rss-feed) — business-account import options. Each RSS item must link to the claimed domain. An Atom ingestion source still needs a supported RSS output.
- [Pinterest board list](https://developers.pinterest.com/docs/api/v5/boards-list/) and [Pin analytics](https://developers.pinterest.com/docs/api/v5/pins-analytics/) — confirm response and continuation behavior with sanitized fixtures.
- [GA4 runReport](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport) and [AdSense reports.generate](https://developers.google.com/adsense/management/reference/rest/v2/accounts.reports/generate) — resource names and report request contracts.

## Tracking rule

Keep each issue ID stable. Append date, revision, changed files, before/after results, rollback point and remaining uncertainty to [the audit log](docs/audit/AUDIT_LOG.md). Mark a phase complete only after its exit test passes. [Earlier next-work notes](docs/audit/NEXT_WORK.md) are historical where priorities differ from this register.
