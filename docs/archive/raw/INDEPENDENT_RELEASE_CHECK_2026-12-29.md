# PinPilot AI independent release check

29 December 2026 · Review of the final Antigravity Phase 10–19 handover and the Windows workspace

**Decision — keep the release in dry run.** The local code includes substantial work on ingestion, rendering, hosted assets, safety checks and reporting. The evidence supports testing the product locally. It does not establish unattended live publishing to 1,000 accounts or reliable operation at a million rendered Pins.

## Reviewed snapshot

Git HEAD was `1bd5ae8`. Before adding this note, `git status --short --untracked-files=all` listed 69 modified files and 49 untracked files. New migrations, tests and release scripts are among the untracked files. A checkout of HEAD alone will miss work. Preserve the whole reviewed source and record a release commit after review. No commit, push, production data change or external publishing was performed during this check.

Both final archives matched the **last** pair of hashes in the supplied report. Earlier hashes refer to earlier builds.

| Archive | Bytes | SHA-256 |
| --- | ---: | --- |
| PinPilot_Standalone.zip | 283,822,575 | `10B211477593EE054574A2C33C4135220E1BF40E2745AB36381163A7EE163AAD` |
| PinPilot_Source.zip | 5,179,767 | `A5F2860B13FD013CC168CAD058C37A2444C4D976882ADCE22AFFF2D8C232980E` |

The standalone archive included both Noto fonts and defaulted to `PINTEREST_DRY_RUN=true`, `DRY_RUN_DEFAULT=true` and `ENABLE_AUTO_APPROVAL=false`. Neither archive showed symlink entries. The source archive had no root `.env`. The compared source, migrations, tests, scripts and documentation matched the workspace except for the subsequently updated `ANTIGRAVITY_HANDOVER.md`. These checks establish archive identity and selected contents. They do not establish runtime correctness or a comprehensive secrets audit.

## Independent checks

- **Final isolated rerun — 343 passed, 0 failed, 1 skipped out of 344.** Vitest recorded 44 passing files and one skipped file in 168.81 seconds after the font fixture correction. The skipped file was `tests/phase9-redis-recovery.test.ts`. The temporary PostgreSQL server shut down cleanly.
- Counted 39 Prisma models, 7 enums, 13 migrations and 45 test files. Applied the migrations to an isolated PostgreSQL 16 database and observed no Prisma schema drift.
- TypeScript no-emit checks passed for database, config, AI, integrations, pin-render, API, worker and web. Web lint currently runs TypeScript. A dedicated ESLint check is a separate task.
- The test environment used disposable database and filesystem fixtures, offline settings, disabled external fetch and a BullMQ substitute. The bundled Redis runtime failed to initialize in this restricted Windows environment. The real Redis recovery case was skipped. This is a limit of this check, not evidence of a Redis defect on the owner's machine.
- The initial isolated run recorded 342 passes, one skip and one failure. The font license assertion resolved a path under the temporary working directory. Repeating the editorial suite with the real bundled fonts and license in the fixture passed all four tests.
- Antigravity reported a 10/10 build, 344/344 on real Redis, two clean Windows launches, upgrade and restore rehearsals and benchmark timings. Those exact conditions were not independently repeated. The HTTP page checks in `scripts/test-standalone.ps1` around lines 209–211 do not exercise clicks or rendered browser behavior. Interactive browser QA, another PC, live Pinterest delivery, Google sync and cloud transfers remain unverified.

## Reproduced defects

These checks invoked the compiled application services with controlled in-memory database responses and network access disabled. The Studio comparison used the PNG data returned by the renderer. They are service-level reproductions. No owner records were changed.

### 1. Eligible creatives beyond the first 2,500 can remain invisible

`apps/api/src/services/publishing.service.ts` lines 694–750. The preview starts from an empty ID on every invocation. It reads pages of 250 and stops at 2,500. Filtering and assignment happen after the cutoff.

With 2,500 approved creatives belonging to an unmapped campaign followed by one approved creative in a mapped campaign, both runs stopped at ID 02500 with zero proposals. Running against ID 02501 alone produced one proposal. The bounded read solves a memory problem but can indefinitely exclude later eligible work while the first page set persists.

**Acceptance test** — retain the memory bound, expose a continuation or rotate a persisted owner-scoped cursor, wrap fairly across sites and reach the mapped candidate on a subsequent pass. Cover concurrent calls, restart and paused owners. This finding concerns the preview path.

### 2. Layout recommendations can mix sites and overstate the sample

`apps/api/src/services/analytics.service.ts` lines 614–711 and 719–798. Site A had one measured Pin with 1,200 impressions and 90 outbound clicks, plus two Pins without reports. Site B had no Pins. The unfiltered request returned `RECOMMENDATIONS_READY` for both sites with three placements and 1,200 impressions each. The owner-scoped approval method also accepted a valid layout, `arch-frame`, with no qualified recommendation in the fixture.

**Acceptance test** — group by website and layout, count distinct measured placements in the selected period, and recheck the specific recommendation on approval. In this fixture neither site should qualify. With three qualified reports for A, only A should qualify. Keep manual brand editing separate. Aggregate in the database or page results to avoid loading all historical Pins and report rows into memory.

### 3. Studio font and logo changes do not affect the tested preview

`apps/web/src/app/studio/page.tsx` lines 93–110 and 646–654, `apps/api/src/services/creatives.service.ts` lines 531–584 and `packages/pin-render/src/editorial.ts` around line 198. With the Garden Crafted editorial cover, changing the stored headline font from Noto Serif to Noto Sans and then setting a logo URL produced three byte-identical PNG data URLs of length 199,802. The preview omits these inputs and the editorial renderer uses a fixed font choice. The URL was a fixture and no external logo download was attempted.

**Acceptance test** — use a known-good local logo fixture, assert visible logo pixels and different typography, and compare Studio with an actual generated creative for the same site. Verify the fallback for an unavailable logo.

## Workflow and capacity gaps found in source

| Area | Evidence and consequence | Required check before rollout |
| --- | --- | --- |
| Mode C and delivery | `publishing.service.ts` lines 63–70 and 748–749, plus `sandbox-route.ts`. Preview returns zero scheduled and proposals. The separate opt-in route requires a simulated trial account. A live API publisher exists for authorized jobs. Automatic draft creation, a simulated job, RSS availability and CSV export are separate from a confirmed live Pin. | Demonstrate one approved, authorized delivery with a resulting Pin URL, destination, board and timestamp. For RSS verify a real feed subscription and observed import. Do not count CSV downloads or feed reads as published Pins. |
| RSS availability | `external-delivery.service.ts` lines 935–965. A single feed with 5,001 matching due, unheld releases returns HTTP 503 before eligibility filtering. The limit is per feed. 10,000 drafts on a website alone do not trigger it. | Add a warning and explicit retention or feed rotation policy. Test 4,999, 5,000 and 5,001 due rows, pause and resume, and preservation of older pending items. |
| Automatic design inputs | `apps/worker/src/generation-processor.ts` lines 445–474. The automatic path supplies at most one photo, zero steps and no before/after evidence. A Studio demonstration with placeholders does not prove multi-photo and step-based generation from real articles. | Run worker fixtures with three distinct photos, genuine article steps and a documented comparison pair. Assert truthful fallback when evidence is missing. |
| Photo provenance | `generation-processor.ts` lines 390–400, 420–434, 488–493 and 606–622. An HTTP article featured image is treated as first-party. After retrying with a curated photo, the original article flag and earlier credit can survive. Regeneration also needs equivalent provenance checks. | Tie the stored source, license, credit and verification to the photo actually rendered. Test broken featured image, curated retry, missing proof and regenerate. Hold uncertain images for review. |
| Duplicates and counts | `generation-processor.ts` around lines 341 and 520 checks a bounded campaign history and uses the stock URL for one duplicate test. The `reconcileCandidateBatch` helper in `packages/ai/src/quality-gate.ts` appears in tests, with no worker call found. | Test duplicates older than 400 rows, concurrent chunks, repeated featured photos and regeneration. Verify durable accepted, held, duplicate and rejected counts against actual attempts after restart. |
| Local storage | `apps/worker/src/asset-sync.ts` around lines 103–121 and 168 still reads local images. Uploading selected assets alone does not reclaim disk space. Generation has an initial disk check in `generation-processor.ts` lines 242–250. | Enforce byte reservations, low-space pause and verified restoration before deleting local assets. Test interrupted uploads and recovery. |

## What the million-candidate test measured

`tests/phase18-capacity-failure.test.ts` lines 229–312 and 413–436 creates 100 sites, 10,000 articles and 1,000 synthetic accounts. It adds 100 to a planning counter for each article, renders **12 physical image sets** in that capacity case and repairs six jobs into a fake queue. The separate Sharp benchmark in the handover covers 25 composited PNGs. The SVG benchmark is a different workload. These are useful component checks. They leave sustained generation, delivery, queue depth, disk growth and recovery at target volume open.

At the reported 113,771 bytes per set, a million sets project to about **106 GiB** before database, logs or backups. The C drive showed about **12 GiB free** during this review. Actual storage depends on the image mix. A full local render would exceed the measured free space.

## Suggested release order

1. Fix the three reproduced defects and add regression tests. Resolve photo provenance, RSS capacity and storage safeguards before scaling. Preserve opt-in, emergency pause and review checks.
2. Repeat the full suite with actual Redis and BullMQ in isolation. Run a browser walkthrough and compare previews to worker PNGs. Test first launch, second launch, rollback and recovery from the exact release ZIP.
3. Pilot Garden Crafted with one authorized account, one board and one approved Pin. Verify the public image, article link, actual Pinterest result and absence of duplicate delivery. Record the channel used. Keep the rest in dry run.
4. Increase load in controlled stages. Record queue age, throughput, disk usage, memory, per-site fairness, error rates and restart recovery. Keep synthetic scale results separate from live delivery counts.
5. Include all reviewed migrations and tests in version control. Rebuild from that revision and publish a matching manifest after approvals.
