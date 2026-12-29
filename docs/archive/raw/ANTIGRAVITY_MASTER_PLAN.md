# PinPilot AI | Antigravity master plan

29 December 2026 | Abid Pinterest | Garden Crafted | Baseline `1bd5ae8`

## Copy this instruction into Antigravity

> Read ANTIGRAVITY_MASTER_PLAN.md in the project root and inspect the current Git state. Start Phase 10 with the RSS pause and channel tests. Reproduce the failures before editing, implement the fixes, then run the acceptance checks below. Continue in dependency order through Phase 19 where feasible. Keep an evidence log in ANTIGRAVITY_HANDOVER.md, with the current phase, changed files, test commands, results, remaining risks and next action. Preserve existing work. Use disposable data and offline transports. Leave owner credentials, real accounts, public publishing, remote pushes and USB distribution untouched. Report any live or hardware checks as pending. Keep dry-run enabled. Do not declare a phase verified solely from build success.

## What success means for Abid

Garden Crafted comes first. An owner adds a site once, imports articles and chooses a brand, route, review policy, creative target and cadence. A genuinely new article can then produce distinct, traceable drafts, pass quality checks, receive approval and enter the permitted delivery path. One dashboard must say what is queued, what was handed off, what was actually published, and what requires attention.

- **No paid tool required for the baseline.** Start with local generation and existing licensed imagery. Keep paid AI, hosted storage and live account connections optional. Show a precise setup blocker when a feature depends on an external service.
- **Delivery paths are separate.** CSV requires a manual upload. RSS exposes eligible content for Pinterest to fetch after the owner configures a claimed site and destination board. Only an authorized API connection can provide a direct API receipt. Keep sign-in on provider-owned screens. No stored Pinterest passwords, OTP collection or browser session automation.
- **Scale is a capacity target.** 100 sites × 100 articles × 100 candidate Pins = 1,000,000 candidates. Treat 1,000 authorized account records as a separate routing dimension. Never multiply every candidate by every account. Generate in small batches based on need, quality, disk space and actual publication capacity. Stop at fewer than 100 when distinct, supportable ideas run out.
- **Existing defaults are safeguards.** The 100 active creatives per article and 200 per generation request are configurable defaults. A separate export DTO allows up to 200 selected items. Retain limits and expose them in the UI. Larger workloads need resumable chunks and quota checks, not bigger unbounded requests.

## Evidence and corrections to earlier reports

The baseline working tree was clean before this document. The local standalone archive digest matched the supplied Antigravity report. The repository has 36 test files, 38 Prisma models and seven migrations. Antigravity reported 307 passing tests and a 10/10 build. This review did not rerun that suite, the Windows smoke test, real Redis or a live Pinterest connection. The original 87 issue IDs remain the historical register. Map each new result back to those IDs where applicable. Keep implemented, reproduced, verified and awaiting live evidence separate.

The following observations came from running current TypeScript service methods in memory, transpiled with TypeScript. Database calls used synthetic objects that honored relevant filters and limits. The pause callback, PNG fetch and provider dependencies were simulated. No network, real database or real image load was involved. These small probes establish specific behavior. They do not measure production throughput.

| ID | Fixture and observed result | Regression requirement |
| --- | --- | --- |
| R1 | One verified site, one due RSS item, pause callback returning true. The feed returned one item and called the pause check zero times. | No items may be exposed while paused or when controls are unavailable. Resume restores the same eligible GUIDs. |
| R2 | The authenticated service received an RSS batch ID for the same owner. Its CSV download contained the RSS item. RSS preview also returned CSV content. | RSS-only receipts must never produce an importable CSV in preview, confirmation or download. Valid CSV receipts still work. |
| R3 | 25 daily sites last synced two hours ago, followed by a five-minute site last synced ten minutes ago. One site was due. Zero sync attempts occurred. | Select due work before applying the limit. The 26th site must be processed in this sweep. |
| R4 | 500 past bookings followed by one future booking. The calendar returned 500 past rows and omitted the upcoming booking. | A requested future week includes the booking. Page through all rows without omissions or duplicates. |
| R5 | 501 matching creatives with ten impressions and one outbound click each. Ledger totals reported 500 creatives, 5,000 impressions and 500 clicks. | Full-scope totals must be 501, 5,010 and 501 even when only one page is rendered. |
| R6 | One 200-item preview launched 200 simultaneous simulated PNG checks. | Bound concurrency across requests. Start with four checks per process, measure memory and network use, and tune explicitly. |
| R7 | With API_URL and APP_URL absent, RSS preview returned a loopback feed URL. | Never present a local or unreachable address as a live feed. Allow local preview with a clearly labelled setup state. |

### Source map

- `apps/api/src/services/external-delivery.service.ts` — buildFeedUrl, setup, enable, release, history, download and feed. The confirmation pause guard does not cover subsequent feed reads. There is one SiteFeed per website. Releases are served from snapshots with a 100-item feed window.
- `apps/worker/src/website-sync.ts` — syncDueWebsites limits candidates before checking frequency. Its scheduled WordPress pass starts at page one, requests up to 10 × 50 posts and reads up to 100 RSS entries. Compare this path to manual sync in `apps/api/src/services/websites.service.ts`.
- `apps/api/src/services/publishing.service.ts` — getCalendar and runAutopilotDispatch. The latter explicitly returns scheduledCount = 0. The worker currently preserves the preview-only behavior. Treat true automation as an opted-in feature expansion.
- `apps/api/src/services/analytics.service.ts` — getAttributionLedger takes 500 rows, then calculates totals on that slice. Distinguish complete totals from unavailable GA4, cost and revenue fields.
- `apps/api/src/services/campaigns.service.ts` and `apps/worker/src/generation-processor.ts` — check existing spend and counts. An atomic reservation for prospective concurrent work was not evident. Verify with simultaneous clients before calling it fixed.
- `packages/pin-render/src/public-asset.ts` — resolves public paths and verifies public PNG bytes. A configured URL alone cannot transfer the local file. No automatic R2 upload was found in the inspected generation path.

## Phase 10 | Repair demonstrated failures before adding automation

### 10A. Pause, channel and feed lifecycle (R1, R2, R7)

1. Add failing tests against the service and HTTP routes. Preserve the Phase 3 owner lock, stable release IDs and existing approvals. Recheck controls on every public read and before the final handoff. Verify active owner, website, campaign, matching current origin, board binding and release eligibility. Hold stale or changed material for review. Keep failure responses uncached. Explain that previously downloaded files or Pins fetched by Pinterest cannot be recalled through Pause All.
2. Return only a human-readable preview before confirmation. Keep downloadable CSV exclusive to confirmed CSV receipts. Scope by owner, channel and selected batch. Define a safe recovery path for a lost confirmation response. A retry with the same request must find its original receipt. Do not create a second channel or change posting times silently.
3. Bind confirmation to the reviewed feed ID, site, board, timing and content. Recheck during the transaction. Cover disable, re-enable, board change, domain change, cancellation and an expired preview. Preserve receipt history. Add an explicit disposition for future releases when a feed is disabled.
4. Verify site control with the exact site-specific challenge through a bounded public HTTPS fetch. Keep Pinterest's own claim step separate. Require a configured public feed origin and verify the published XML path through the actual hosting route before marking it live. Do not substitute an image CDN URL for the RSS endpoint.
5. Correct the old global `all.xml` instructions, automatic posting promises, unsupported ZIP labels and inaccurate batch claims throughout the guide and UI. Keep existing 19 screenshots unless outdated. Validate the working instructions inside both final ZIPs.

**Pass when** R1, R2 and R7 are green plus paused after confirmation, controls offline, wrong owner, inactive site, inactive campaign, future item, stale board, duplicate confirm and CSV re-download cases. Run with disposable PostgreSQL and an isolated Redis instance. Mark real Pinterest acceptance separately.

### 10B. Fairness, completeness and resource use (R3 through R6)

1. Store or calculate the next due time consistently. Select due work first, claim each site once across manual and scheduled runs, and add retry delay for failures. Give owners and sites fair turns. Retain bounded parallelism. Do not mark total source failure as a successful empty sync.
2. Implement a time-window calendar with a stable (scheduledFor, id) cursor. Include external releases with clear channel labels. Add pagination to the attribution ledger and receipt history. Aggregate totals over the full authorized date and website scope. Test tied timestamps and changing page sizes.
3. Queue PNG checks with bounded concurrency, timeouts, cancellation, limited retries and row-level errors. Keep network work outside write locks. Refresh validity before confirmation. Do not write partial release batches.
4. Reserve projected paid costs and article capacity atomically before enqueue. Include pending work, retries, cancellation, crash recovery and month rollover. Reconcile reservation versus actual usage exactly once. A zero-dollar limit should prevent paid calls while allowing deterministic offline drafts. This last behavior is an owner-oriented enhancement to the current all-generation block.

**Pass when** R3–R6 are green. Race two requests that each fit individually but exceed the combined budget or article ceiling. Only the allowed quantity may proceed. Test with 501 and 10,001 rows. Rerun previous phase regressions before starting new automation.

## Phases 11–13 | Build the automation path

### 11. Article changes to generation jobs

- Reuse one ingestion pipeline for manual and scheduled WordPress, RSS and sitemap work. Preserve the original article URL, canonical identity and meaningful version. Persist resume cursors, finish archive backfill and handle removals, legal pages and partial failures. Avoid fetching the same article twice.
- Add a per-campaign opt-in with an explicit start date, eligible categories, new-only versus historical backfill, target count, chunk size and review mode. Default to new-only with review. Show estimated queue size, disk and paid usage before enabling historical work.
- Write an article-version event with the article transaction. Deduplicate by owner, site, article version, campaign, policy revision and chunk. Reuse generation leases, checkpoints and outbox repair. A second sweep after a crash must resume only missing work. Invalidate stale drafts on edits, and hold future releases whose approved source changed.

**Pass when** two simultaneous syncs of 100 articles result in exactly 100 eligible first-version events for one campaign. Repeating an unchanged sync creates zero jobs. Change one article and see one new version. Test a multi-page archive beyond 500 articles, repeated source URLs, a worker restart midway through rendering, and a site with zero eligible articles.

### 12. Public assets and verified site feeds

- Support an existing direct HTTPS host first. Add optional R2-compatible upload behind a storage interface. Never require a paid plan for local drafts. Persist the storage key, content digest, byte count, dimensions and verification time. Keep local-only, uploading, ready, failed and expired states visible.
- Use bounded background uploads, stable immutable object names, retry with backoff and recheck after restart. Verify a direct public HTTPS response, 1000 × 1500 PNG and matching digest before release. Keep assets referenced by scheduled, exported or published content. Start cleanup with a dry-run inventory and restore plan.
- Show separate statuses for inbound website ingestion, outbound RSS hosting and Pinterest connection. A public URL generated on the PC does not make the PC continuously reachable. Use a hosted feed endpoint or an explicitly configured reverse proxy. Check reachability from outside the local network. Explain how a local shutdown affects feed availability and pause propagation.

**Pass when** a missing file, changed bytes, invalid MIME type, failed upload, expired URL, unavailable feed or deletion cannot produce a false ready state. Test 101 due RSS items and define retention so the feed window cannot silently discard unseen items. Verify stable GUID, UTC release time, actual byte count and valid XML. Use an isolated storage fixture before any separately authorized public test.

### 13. Scheduling, authorization and Mode C

- Preserve manual review and assisted preview. Add a separate explicit owner opt-in for unattended operation by website, campaign, route and channel. Start in simulation. Record who enabled it, allowed scope and how to stop it. Reuse scheduling, approval and dispatch services. Never enqueue directly from a UI rule that skips these checks.
- Automatically progress only eligible, distinct content through enabled routes. Any hard failure, unclear image rights, broken link, expired authorization or uncertain outcome goes to review. Use the existing campaign-local calendar cap, account warm-up, 30-minute account spacing and 24-hour same-article rule across accounts for the same site. Apply the strictest applicable setting.
- Preserve separate destinations for account, board and channel. Current external capacity is grouped by website. Before enabling multi-account external scheduling, define an owner-confirmed mapping and migration. If the destination cannot be verified, hold the item. Do not infer permission from an email address or rotate accounts to avoid limits.
- Reuse durable intents, unique job IDs, lease fencing, retry limits and receipt reconciliation. Stop one affected account without blocking healthy ones. Start with a fair bounded planner that does not collect every candidate in memory.

**Pass when** one new article completes the simulated pipeline with no manual action after explicit opt-in. Repeat with opt-in off and verify no unattended release. Run two sweeps concurrently, pause during processing, restart workers, change board or article, revoke access and simulate a timeout after remote acceptance. No duplicate receipts or cross-site deliveries. CSV remains a manual import and RSS exposure has a separate status from confirmed publication.

## Phases 14–17 | Editorial quality and measurement

### 14. Premium rendering engine

Start with three Garden Crafted prototypes before expanding the template library. Keep 1000 × 1500 PNGs, 300 × 450 thumbnails and a narrow mobile preview. Bundle licensed fonts with their licenses and deterministic fallback. Use measured text wrapping, safe margins, photo-aware crop, subtle gradients and clear hierarchy. Replace the single-photo collage with distinct licensed images. Only label before/after when the source genuinely supports that comparison.

**Pass when** short, long, Unicode and punctuation-heavy headlines fit on a clean Windows machine. Compare thumbnails and originals visually. Reject clipped text, low contrast, missing fonts, incorrect subjects, fake transformations and blank backgrounds. Save sample images and render timings.

### 15. Brand kits and eight template families

Garden Crafted uses dark teal #345553 and #134E4A with cream, sage and restrained terracotta. Keep each website's fonts, palette, logo, domain, preferred layouts and crop settings isolated. Use relevant article images first when licensed. Store source, credit and usage rights for every stock photo. Build an editable Studio preview with per-site presets.

| Family | Best use | Required content |
| --- | --- | --- |
| Editorial cover | Garden feature or home tour | One strong portrait and a concise hook |
| Arch frame | Herbs or interior styling | One image with a clear central subject |
| Gallery print | Plant profiles | Detail photo and accurate caption |
| Frosted panel | Dense backgrounds | Real blur beneath readable text |
| Three-photo mosaic | Project or recipe | Three distinct, related assets |
| Editorial cheat sheet | Plant-care how-to | Three or four verified article steps |
| Two-photo comparison | Documented transformation | Matched, evidenced photos and accurate labels |
| Photo strip | DIY sequence | Ordered process photos with short captions |

**Pass when** all eight layouts have distinct sample outputs with Garden Crafted, food and interiors fixtures. Render at least two headline lengths for each. Missing inputs must select a compatible layout or ask for review. Preserve approved output when presets change.

### 16. Quality and duplication

Ground titles, overlay text, descriptions, hashtags, alt text and checklist steps in the actual article. Remove filler and repeated keywords. Compare normalized text, visual similarity, source photos and destination history across chunks. Run quality checks on regenerated work too. Surface the reason and remediation for every hold.

**Pass when** unrelated stock photos, unsupported numbered promises, repeated hooks, near-identical images, empty steps and broken links are flagged. A 100-candidate request should report generated, rejected, duplicate, held and accepted counts that reconcile. Never fill a quota with weak variants.

### 17. Analytics and learning

Track outbound clicks, impressions, saves, campaign, route, creative version and template. Keep actual values, estimates, missing data and dry runs separate. Distinguish site revenue from attributable Pin revenue. Persist UTM identifiers where appropriate. Report sample size and comparable date windows. Start with recommendations, with explicit approval before changing a brand preset.

**Pass when** totals reconcile across pages and channels. Test missing reports, zero denominators, duplicate imports, delayed reports and multiple placements. A CSV receipt or RSS fetch must not create a published impression. A small sample must not declare a winner.

## Phases 18–19 | Prove scale and package the result

### 18. Capacity and failure testing

1. Exercise one synthetic Garden Crafted site with 20 articles, then ten mixed sites, then 100 sites × 100 articles. Use 1,000 synthetic authorized account records and mixed account ages. No live bulk posts.
2. Model one million candidate records in resumable stages. First test metadata, planning and queue recovery. Benchmark a representative PNG sample separately and project storage using measured file sizes. Check available disk before generating. State exactly how many files were physically rendered.
3. Test at least one sustained worker run, slow providers, unavailable Redis, PostgreSQL restart, duplicate events, stalled leases, full disk, pause, cancellation, removed assets and throttling. Track throughput, peak RAM, disk, p50/p95 latency, queue depth, oldest job age, database connections and recovery time. Record hardware and configuration.
4. Require zero duplicate confirmed sends, cross-owner deliveries, paid calls above reserved limits and unexplained lost jobs. Show per-site progress and full accounting. Define acceptable hardware-specific throughput and wait time before the run. If the machine cannot support a stage, report the measured ceiling.

### 19. Release, documentation and evidence

- Provide reproducible, tracked test instructions or sanitized scripts. The report names run_full_suite.ps1 and test_usb_standalone.ps1. They were not located among tracked baseline files. Recover them where available or provide equivalents. Use isolated PostgreSQL, Redis, uploads, test secrets and provider mocks. Never point reset or seed scripts at owner data.
- Record exact source revision, package versions, build, test counts including skips, migration deploy and schema diff, five-to-current and seven-to-current fixture upgrades, rollback rehearsal and backup restoration. The real Redis test is conditional on RUN_REAL_REDIS_TEST=true. Verify real persistence across a process restart separately from same-process GET checks.
- Build source and standalone archives from the same revision. Exclude private configuration, credentials, logs, owner data and backups. Verify hash, extraction to a path with spaces, first-run credentials, login, dashboard flows, dry-run, clean shutdown and second launch. Record a genuine second-machine test separately. USB is deferred by the owner.
- Update README, roadmap, handover, audit log, next work, project brief and HTML guide. Validate instructions and screenshots against the packaged UI, especially the RSS route, supported channels, default limits and Mode C. Document the owner backup and controlled credential migration plan. Never replace a token encryption key without protecting existing encrypted records.
- Leave live mode off. A later owner-authorized pilot starts with one claimed site, one destination, one approved creative and a verified result. Expand only after reviewing the evidence. Keep optional WordPress companion integration, motion Pins and Facebook outside the critical release path.

## Evidence to return after each phase

| Field | Required evidence |
| --- | --- |
| Scope | Baseline revision, phase, issue IDs, files changed and migration impact |
| Before | Fixture, actual failure and expected behavior |
| After | Executed commands, pass/fail/skip counts, artifact paths and relevant screenshots |
| Limits | What was mocked, what was measured, what remains unverified and rollback steps |
| Decision | Ready for next phase, blocked by a named dependency or requires owner action |

Do not overwrite the historical issue register. Add dated status and evidence to the shared handover. Leave unresolved items visible. The first implementation result should be a test that fails because a paused RSS feed still exposes a due item.
