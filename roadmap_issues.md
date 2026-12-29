# PinPilot AI | Issues and phased repair roadmap

**29 December 2026** · Abid Pinterest · First site [Garden Crafted](https://gardencrafted.online/) · Branch `master`

> **Release decision — Phases 0–20 + Pin Storage + Final Engineering Pass complete & verified (`48/48` Vitest suites, `358/358` tests, `8/8` lint, `10/10` monorepo build, `13` migrations / `39` models, Sharp `concurrency(1)` stability `40/40`, multi-drive `version: 2` backup/restore, `LOW_DISK_WARNING`, and Garden Crafted read-only pilot passing).** Live Pinterest publishing remains disabled (`DRY_RUN_DEFAULT=true`, `PINTEREST_DRY_RUN=true`) pending operator credentials, controlled secret rotation, public HTTPS image hosting (`R2_PUBLIC_URL`), and a 5–10 site pilot. See [FINAL_RELEASE_REPORT.md](FINAL_RELEASE_REPORT.md), [OWNER_SETUP_GUIDE.md](OWNER_SETUP_GUIDE.md), [ANTIGRAVITY_HANDOVER.md](ANTIGRAVITY_HANDOVER.md), [AUDIT_LOG.md](docs/audit/AUDIT_LOG.md), and [NEXT_WORK.md](docs/audit/NEXT_WORK.md).

[Evidence and scope](#evidence-and-scope) · [Connection options](#connection-options) · [Issue register](#issue-register) · [Delivery plan](#delivery-plan) · [Test recipes](#test-recipes) · [Official references](#official-references)

## 29 December 2026 — Final Completion Summary

All 87 entries across Phases 0–9 (`00.1–09.6`) plus Master Plan Phases 10–20, `Settings -> Pin Storage`, multi-drive `version: 2` backup/restore, Sharp Windows stability (`concurrency(1)`), `LOW_DISK_WARNING`, and `extractStepsFromArticleText` `<ol>`/`<ul>` fix are implemented and regression-tested (`48/48` suites, `358/358` tests). The historical 27–28 December audit evidence register below is retained verbatim for traceability.

## Second review

**27 December 2026** - 87 open entries across phases 0 through 9. No product fixes have shipped. [Evidence and limitations](docs/audit/AUDIT_LOG.md#27-december-2026---full-test-run-and-second-review) and [next actions](docs/audit/NEXT_WORK.md). Start with a tested restore and a forward schema upgrade. Do not disconnect live accounts during testing.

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
