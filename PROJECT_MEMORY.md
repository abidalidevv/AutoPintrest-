# PinPilot AI — Complete Project Memory & Engineering Handover

**Last Updated:** 30 December 2026  
**Owner / Main Admin:** Abid Ali (`owner@pinpilot.local` / `admin@pinpilot.ai`)  
**First Target Website:** `https://gardencrafted.online/` (*Garden Crafted*)  
**Repository:** `c:\Users\Ali\Desktop\pintrest` (branch: `master`, remote: `https://github.com/abidalidevv/AutoPintrest-.git`)  
**Safety Mode:** `DRY_RUN_DEFAULT=true` and `PINTEREST_DRY_RUN=true` (Live publishing stays **OFF** until explicitly enabled by owner)  
**Latest Verified Commit:** `248c89c` (NOT pushed to GitHub)

> **Purpose:** This single file preserves the complete technical and business memory of PinPilot AI so the owner or any future AI developer can resume development months later with **zero prior chat history**. No passwords, API keys, tokens, or private keys are stored here.

---

## Table of Contents
1. [Business Objective & Owner Requirements](#1-business-objective--owner-requirements)
2. [Technology Stack & Monorepo Architecture](#2-technology-stack--monorepo-architecture)
3. [Database Schema & Migrations (`15` Migrations, `39` Models)](#3-database-schema--migrations)
4. [Completed Phases (0–20 + Final QA + WordPress Connector v1.1)](#4-completed-phases)
5. [All Publishing Methods & Actual Capabilities](#5-all-publishing-methods--actual-capabilities)
6. [WordPress Connector v1.1 (Optional, Disabled by Default)](#6-wordpress-connector-v11)
7. [Pinterest API Alternatives & Account Limitations](#7-pinterest-api-alternatives--account-limitations)
8. [All 16 Pin Design Layouts](#8-all-16-pin-design-layouts)
9. [Storage, Multi-Drive `D:\` Selection & Backup/Recovery](#9-storage-multi-drive-selection--backuprecovery)
10. [Important Bugs Found & Resolved](#10-important-bugs-found--resolved)
11. [Remaining Limitations, Unverified Items & Future Priorities](#11-remaining-limitations-unverified-items--future-priorities)
12. [Environment Variables (Names Only — Never Secrets)](#12-environment-variables-names-only)
13. [Installation, Build, Test & Packaging Commands](#13-installation-build-test--packaging-commands)
14. [Verified Release Archives & SHA-256 Checksums](#14-verified-release-archives--sha-256-checksums)
15. [Garden Crafted Pilot & Multi-Website Strategy](#15-garden-crafted-pilot--multi-website-strategy)
16. [Documentation Map (After Final Consolidation)](#16-documentation-map)
17. [Exact Instructions & Ready-to-Copy Prompt for Future AI Developers](#17-future-ai-developer-continuation-prompt)

---

## 1. Business Objective & Owner Requirements

- **Goal:** Drive sustainable organic Pinterest traffic to content websites (starting with `https://gardencrafted.online/`) and track outbound clicks, engaged sessions (GA4), and AdSense revenue.
- **Core Workflow:** Website Sync → Article Discovery → Diverse Original Pin Generation → Quality Gate & Deduplication → Approval → Fair Scheduling → Authorized Delivery (API / Existing RSS / CSV / Sandbox / Optional WordPress Connector) → Analytics & Revenue Attribution.
- **Scale Target:** Designed for multi-website management (`100` sites × `100` articles × multiple distinct Pin variations), bounded memory/cursor pagination, and fair round-robin rotation.
- **Strict Non-Goals / Policy Constraints:**
  - **NO** password-based Pinterest browser bots or OTP scraping.
  - **NO** automated deletion of local generated images.
  - **NO** live publishing without explicit owner credentials and consent.
  - **NO** pushing to GitHub unless explicitly requested by owner.

---

## 2. Technology Stack & Monorepo Architecture

- **Orchestration:** `pnpm@10.5.2` workspaces + **Turborepo 2.x**, TypeScript `5.7+`
- **Frontend (`apps/web`):** Next.js 15 (App Router), React, Tailwind CSS, TanStack React Query, Recharts, Lucide Icons — **16 dashboard routes** (`/`, `/websites`, `/articles`, `/niches`, `/campaigns`, `/pinterest`, `/studio`, `/creatives`, `/review`, `/calendar`, `/queue`, `/automation`, `/analytics`, `/integrations`, `/settings`, `/login`). Uses same-origin proxy rewrites (`/api/:path*`, `/uploads/:path*`).
- **Backend API (`apps/api`):** NestJS 11 (`@nestjs/platform-express`), Swagger (`/api/docs`), global `ValidationPipe`, RFC 7807 `ProblemDetailsFilter`, prefix `/api/v1`, Argon2id auth + PostgreSQL-backed `sessions`.
- **Background Worker (`apps/worker`):** Persistent daemon (`WorkerEngine`) running:
  - BullMQ queues: `pin-generation`, `pin-publishing`, `analytics-sync`
  - Periodic orphan job reconciler (`reconciler.ts`)
  - Scheduled website sync (`website-sync.ts`)
  - Optional WordPress Connector auto-schedule sweep (`wordpress-connector-sync.ts`) — only runs for sites explicitly opted into `wpConnectorEnabled && wpConnectorAutoSchedule`.
- **Database (`packages/database`):** PostgreSQL 16 + Prisma ORM `6.19.3` (**39 models, 7 enums, 15 migrations**).
- **Queue / Coordination:** Redis 7/8 (shared emergency pause key `PAUSE_KEY = 'pinpilot:publishing_paused'`, circuit breaker sync, runtime settings sync).
- **Shared Packages:**
  - `packages/config` — Zod env validation, `resolveMonorepoRoot()`, `resolveUploadsDir()`, `PinStorage` / `resolvePinReadRoot()`.
  - `packages/shared` — DTOs, enums, `EncryptionService` (AES-256-GCM), `PAUSE_KEY`, `deliveryPolicy`.
  - `packages/ai` — Multi-key `ApiKeyPool` (round-robin + 429 cooldown), `Groq` / `Cerebras` / `OpenRouter` / `Gemini` / `OpenAI` + `offline` deterministic mode, `BulkTopicIdeator`, grounded 7-axis `QualityGate`, 9 stock photo adapters (`Pexels`, `Unsplash`, `Pixabay`, `Wikimedia Commons`, `Openverse`, `NASA Image Library`, `Flickr`, `Freepik`, `Curated Offline`).
  - `packages/pin-render` — Sharp/SVG composite renderer (`1000×1500` full, `300×450` thumb, `160×240` mobile), bundled `NotoSans-Bold` / `NotoSerif-Bold` fonts, WCAG contrast checks, per-site Brand Kits, Windows `sharp.concurrency(1)` heap-corruption mitigation.
  - `packages/integrations` — SSRF guard (`ssrf-guard.ts`), HTML extractor, WordPress REST client, RSS parser, Pinterest API v5 client, `SlotPlanner`, `planAutopilotRoundRobin`, `RateLimiter`, Redis-synced `CircuitBreaker`, `JobReconciler`.
  - `packages/analytics` — UTM builder, GA4 & AdSense clients, Pinterest Analytics client, Attribution Ledger, Unit Economics.
- **Standalone Windows Runtime:** Zero-install, zero-symlink bundle (`PinPilot_FINAL_Windows.zip`) bundling Node.js, stripped PostgreSQL 16, Redis 8, flat production `node_modules`, SQL DDL schema, `START_STANDALONE.bat`, and `STOP_STANDALONE.bat`.

---

## 3. Database Schema & Migrations

- **Prisma Models:** `39` models, `7` enums (schema at `packages/database/prisma/schema.prisma`).
- **Migrations (`15` total, verified `No difference detected` on fresh PostgreSQL 16):**
  1. `20261119203403_init`
  2. `20261119210110_add_sessions_table`
  3. `20261228000100_restore_current_schema`
  4. `20261228000200_delivery_approval`
  5. `20261228000300_account_routes`
  6. `20261228000400_reservation_recovery`
  7. `20261228000500_external_delivery`
  8. `20261229000100_phase10_guards`
  9. `20261229000200_phase11_ingestion_events`
  10. `20261229000300_ingest_scan_progress`
  11. `20261229000400_public_asset_checks`
  12. `20261229000500_sandbox_routes`
  13. `20261229000600_phase15_brand_kits`
  14. `20261229000700_wordpress_connector` *(additive optional WP Connector fields on `websites` & `campaigns`)*
  15. `20261229000800_wp_connector_encrypted_token` *(AES-256-GCM persistent pairing token + `wp_connector_auto_schedule` + `wp_connector_default_board`)*

---

## 4. Completed Phases

- **M0–M8 + Phases 0–9:** Backup/recovery, schema parity, non-destructive Pinterest disconnect, Redis fail-closed `PAUSE ALL`, owner-row lock serialization, warm-up caps, 2-step CSV export, verified site RSS feeds, resumable WP/RSS/Sitemap sync, article-grounded quality gate, `ApiKeyPool`, `$0` budget cap, disk preflight, truthful analytics (no synthetic fallbacks), standalone Windows packaging.
- **Phases 10–19:** Fail-closed RSS/CSV channel separation, leased discovery & `ArticleVersionEvent`, public R2/HTTPS asset sync, consent-gated Mode C Sandbox, editorial rendering engine with bundled fonts & WCAG contrast, per-site Brand Kits + 8 editorial families + Studio preview, topic relevance + exact batch reconciliation, sample-gated analytics recommendations, `100×100×1,000×1M` candidate modeling & chaos recovery, `5→13` & `7→13` upgrade/rollback rehearsals.
- **Phase 20 + ChatGPT Final Check + `Pin Storage`:** Rotating owner autopilot cursor (past 2,500 unmapped creatives), site-isolated learning recommendations, Studio font/logo preview parity, numbered `<ol>` step extraction, RSS pagination beyond 5,000 releases, `Settings → Pin Storage` drive selector (`D:\PinPilot-Pins\<id>\`).
- **Final Engineering & QA Pass (`29fdde3`):** Windows Sharp `concurrency(1)` + `64MB` cache stability fix, multi-drive `version: 2` backup/restore (`scripts/recovery.mjs`), `LOW_DISK_WARNING_MB` + `LOW_DISK_SPACE_WARNING` `AuditLog`, `<ol>`/`<ul>` step extraction fix, Garden Crafted live read-only pilot.
- **Optional WordPress Connector v1.1 (`8295662`, `230617a`, `92c78ef`, `248c89c`):** Strictly additive, disabled by default; real PNG upload to WP Media Library, persistent AES-256-GCM pairing, per-website & per-board RSS feeds served while PC is off, `wpConnectorAutoSchedule` background worker, `WordPressDeliveryModal` in Creatives, shared `PAUSE_KEY` fail-closed guard, explicit `acceptedIds` validation, fixed `resolvePinReadRoot(uploadPath)` external-drive resolution, and clear live-delivery UI labels.

---

## 5. All Publishing Methods & Actual Capabilities

| Method | Status | API Required? | Notes |
| --- | --- | --- | --- |
| **Official Pinterest API v5 (OAuth)** | Implemented (Dry-Run default) | Yes (Developer App) | Official supported path; live posting requires owner OAuth + disabling `DRY_RUN_DEFAULT`/`PINTEREST_DRY_RUN`. |
| **Existing PinPilot RSS Feed** | Implemented & Tested | No | `/api/v1/feeds/pinterest/site/:feedId.xml`, paginated beyond 5,000 releases; requires public HTTPS hosting. |
| **CSV Bulk Export** | Implemented & Tested | No | 2-step preview → confirm export matching Pinterest Bulk CSV format. |
| **Sandbox / Dry-Run** | Implemented & Tested | No | Default safe simulation mode (`DRY_RUN_READY`). |
| **Optional WordPress Connector v1.1** | Implemented & Unit-Tested (PHP plugin not live-tested here) | No | **Disabled by default.** Uploads real PNGs to WP Media Library, stores future UTC `releaseAt` entries, serves RSS while PC is off. |

Cross-method duplicate prevention uses PostgreSQL `lockOwner` transactions checking both `ExternalDelivery` (`creativeId` `@unique`) and active `Pin` rows (`SCHEDULED`, `PROCESSING`, `PUBLISHED`, `DRY_RUN_READY`).

---

## 6. WordPress Connector v1.1

- **Plugin Source:** `plugins/pinpilot-connector/pinpilot-connector.php` & `readme.txt`
- **Plugin Archive:** `PinPilot_WP_Connector_Plugin.zip` (v1.1.0, `6,490` bytes, `SHA256: E9516F0F354B1533CD0DC40F3E1027CEC085D6C9FF259A4118D968E8ACF5BBD1`)
- **Plugin Endpoints:**
  - `GET /wp-json/pinpilot-connector/v1/health` (token-protected)
  - `GET /wp-json/pinpilot-connector/v1/boards` (token-protected)
  - `POST /wp-json/pinpilot-connector/v1/media` (token-protected, real PNG binary upload, magic header check, 15 MB cap, dedup by `creativeId`, returns permanent public `https://` URL)
  - `POST /wp-json/pinpilot-connector/v1/pins` (token-protected, future UTC `releaseAt`, per-board slug, returns explicit `acceptedIds` / `duplicateIds` / `rejected`)
  - `GET /wp-json/pinpilot-connector/v1/rss.xml` (website feed, emits only due items where `releaseAt <= now`)
  - `GET /wp-json/pinpilot-connector/v1/boards/<slug>.xml` (per-board feed, emits only due items)
- **PinPilot API Endpoints:**
  - `GET /api/v1/websites/:id/wordpress-connector`
  - `PATCH /api/v1/websites/:id/wordpress-connector`
  - `POST /api/v1/websites/:id/wordpress-connector/test`
  - `POST /api/v1/websites/:id/wordpress-connector/test-upload`
  - `POST /api/v1/websites/:id/wordpress-connector/push` (`dryRun: true` default)
- **UI Controls:** `WordPressConnectorModal.tsx` (Websites & Settings), per-campaign `preferredPublishingMethod` selector (Campaigns), `WordPressDeliveryModal.tsx` (Creatives — Preview Dry-Run + checkbox-gated Confirm Real Delivery).
- **Important Note:** WordPress automatic live delivery is **independent of `PINTEREST_DRY_RUN=true`** (clearly labeled in UI). `PAUSE_KEY` (`pinpilot:publishing_paused`) stops *new* PinPilot deliveries (fails closed if Redis is offline), but **previously transferred releases already stored on WordPress must be cancelled or suspended separately in WordPress Admin**.

---

## 7. Pinterest API Alternatives & Account Limitations

- **Pinterest Business Account:** Free to create/convert.
- **RSS Auto-Publish (No Developer API Needed):** Claim website on Pinterest Business, connect RSS URL in **Settings → Bulk Create Pins → Auto-publish from RSS**.
  - Official limitation: **one website can only be claimed by one Pinterest account** (cannot claim the same domain across 100+ accounts via RSS).
- **CSV Bulk Import:** Works without Developer API for semi-automatic bulk scheduling.
- **Developer API Trial Tier:** 1,000/day rate limit; Pins created under Trial are visible only to creator until Standard access approval.

---

## 8. All 16 Pin Design Layouts

1. **8 Classic Template IDs (`packages/pin-render/src/templates.ts`):**
   `headline-hero`, `editorial-magazine`, `minimalist-typography`, `checklist`, `numbered-list`, `step-by-step`, `before-after`, `photo-collage`
2. **8 Editorial Families (`packages/pin-render/src/editorial.ts`):**
   `editorial-cover`, `arch-frame`, `gallery-print`, `frosted-panel`, `three-photo-mosaic`, `editorial-cheat-sheet`, `two-photo-comparison`, `photo-strip`
3. **Additional Garden Prototypes (`EDITORIAL_LAYOUTS`):** `garden-cover`, `garden-arch`, `garden-gallery` (previews in `docs/garden-previews/`).

---

## 9. Storage, Multi-Drive Selection & Backup/Recovery

- **Pin Storage Drive Selector:** `Settings → Pin Storage` (`packages/config/src/pin-storage.ts`, `apps/web/src/app/settings/PinStoragePanel.tsx`).
  - Stores new PNGs & thumbnails in `<Drive>:\PinPilot-Pins\<uuid>\` (config in `data/pin-storage.json`).
  - Never deletes existing images; old images remain readable after switching drives.
  - **Low-disk protection:** Logs `LOW_DISK_WARNING` + `AuditLog` (`LOW_DISK_SPACE_WARNING`) below `LOW_DISK_WARNING_MB` (default `1024 MB`); hard-pauses with `INSUFFICIENT_DISK_SPACE` below `MIN_FREE_DISK_MB` (default `50 MB`).
- **Multi-Drive Backup & Restore (`scripts/recovery.mjs`, `docs/audit/RECOVERY.md`):**
  - Supports `version: 2` manifests when `PIN_STORAGE_CONFIG` points to `pin-storage.json`, covering `database.dump`, default `uploads/`, `pin-storage.json`, and every external `<Drive>:\PinPilot-Pins\<id>\` folder under `external_media/<drive>_<id>/` with SHA-256 verification.
  - Restore never overwrites existing folders (writes `_external/` and `pin-storage.restored.json`).

---

## 10. Important Bugs Found & Resolved

- **Sharp Windows Exit Code `3221226356` (`0xC0000374` `STATUS_HEAP_CORRUPTION`):** Mitigated with `sharp.concurrency(1)` on `win32` + `sharp.cache({ memory: 64, files: 0, items: 64 })` (`40/40` renders passed, `0` failures, bounded RSS `57MB→105MB`).
- **`extractStepsFromArticleText` treating `<ul>` supply lists as steps:** Fixed to number `<ol><li>` items only and strip `<ul><li>` prefixes.
- **WordPress Connector `PAUSE_KEY` mismatch & fail-open bug:** Switched from `pinpilot:global_pause` to shared `PAUSE_KEY` (`pinpilot:publishing_paused`) and made both API & worker fail closed when Redis is unavailable.
- **WordPress Connector assuming success on malformed ack:** Now requires `ack.ok === true && Array.isArray(ack.acceptedIds)`; otherwise rolls back reservations and throws `INVALID_WORDPRESS_ACK`.
- **WordPress Connector `resolvePinReadRoot(cleanRel)` bug:** Passed stripped relative path instead of full `/uploads/${cleanRel}`, breaking external-drive (`D:`) PNG uploads. Fixed in both API & worker (`248c89c`).
- **Earlier Phase 0–20 fixes:** Campaign cap over-scheduling, 2,500-creative cursor starvation, 5,001-release RSS pagination, cross-site analytics mixing, missing Studio font/logo preview, non-destructive Pinterest disconnect, SSRF protection, AES-256-GCM encryption, `user_nicename` / auth persistence. *(See `docs/PROJECT_HISTORY.md`.)*

---

## 11. Remaining Limitations, Unverified Items & Future Priorities

- **Unverified / Environment-Limited:**
  - Live PHP execution (`php -l` / real WordPress activation of `pinpilot-connector.php`) — no local PHP CLI or WP server was available.
  - Interactive Chrome DevTools click-through (`chrome_devtools` MCP unavailable in build environment).
  - Live Pinterest OAuth / posting & real Cloudflare R2 uploads (awaiting owner credentials & consent).
  - `1,000,000` physical PNG renders (modeled only; requires `~106 GB` storage vs `~11 GB` free on `C:`).
  - Second-PC / USB flash-drive hardware test.
- **Recommended Next Steps (When Returning):**
  1. Extract `PinPilot_FINAL_Windows.zip` to `D:\PinPilot\` and double-click `START_STANDALONE.bat`.
  2. Switch `Settings → Pin Storage` to `D:` (or larger drive).
  3. Rotate local `.env` secrets (`SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`) before enabling any live OAuth.
  4. Upload `PinPilot_WP_Connector_Plugin.zip` on `gardencrafted.online`, pair once, run **Test Connection** + **Test Image Upload**, then pilot **5–10 sites** safely.
  5. Optional future work: push local commits to GitHub only when ready, add Cloudflare R2 hosting if scaling beyond WP Media Library.

---

## 12. Environment Variables (Names Only)

- **Database & Queue:** `DATABASE_URL`, `REDIS_URL`, `PG_BIN`
- **Security & Auth:** `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, `INITIAL_ADMIN_PASSWORD`
- **Safety Flags:** `DRY_RUN_DEFAULT`, `PINTEREST_DRY_RUN`, `ENABLE_DEMO_WORKER_PINS`
- **Storage & Rendering:** `PIN_STORAGE_CONFIG`, `MIN_FREE_DISK_MB`, `LOW_DISK_WARNING_MB`, `SHARP_CONCURRENCY`, `R2_PUBLIC_URL`, `PUBLIC_ASSET_BASE_URL`, `PUBLIC_FEED_BASE_URL`
- **AI & Stock Providers:** `DEFAULT_TEXT_PROVIDER`, `MONTHLY_AI_BUDGET_USD`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY`, `PIXABAY_API_KEY`, `UNSPLASH_ACCESS_KEY`, `PEXELS_API_KEY`
- **Integrations:** `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET`, `PINTEREST_REDIRECT_URI`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`

*(Never paste actual secret values into docs, prompts, or Git commits.)*

---

## 13. Installation, Build, Test & Packaging Commands

```powershell
# Install & build
pnpm install
pnpm lint          # 8/8 packages (tsc --noEmit)
pnpm build         # 10/10 packages (including Next.js 15)

# Run full isolated test suite (PostgreSQL 16 + Real Redis 8)
pwsh -NoProfile -File scripts\run-full-suite.ps1

# Run WordPress Connector unit/integration regressions
pnpm vitest run tests/wordpress-connector.test.ts

# Build Windows standalone + sanitized Source ZIPs
pwsh -NoProfile -File scripts\build-standalone.ps1

# Verify standalone Windows ZIP with stripped PATH & path with spaces
pwsh -NoProfile -File scripts\test-standalone.ps1 -ZipPath PinPilot_FINAL_Windows.zip

# Multi-drive offline backup / verify / restore
$env:PG_BIN = "D:\PinPilot\runtime\postgres\bin"
$env:PIN_STORAGE_CONFIG = "D:\PinPilot\data\pin-storage.json"
node scripts/recovery.mjs create postgresql://user:pass@localhost:5432/pinpilot D:\PinPilot\uploads D:\PinPilot_Backups\b1
node scripts/recovery.mjs verify D:\PinPilot_Backups\b1
node scripts/recovery.mjs restore D:\PinPilot_Backups\b1 postgresql://user:pass@localhost:5432/pinpilot_restored D:\PinPilot_Restored\uploads
```

**Latest Verified Counts (30 Dec 2026):**
- `pnpm lint`: **`8/8` passed**
- `pnpm build`: **`10/10` passed**
- Full isolated PG16 + Redis 8 suite: **`15/15` migrations (`No difference detected`)**, Real Redis restart (`restored=true`), **`49/49` suites (`362+` tests; `tests/wordpress-connector.test.ts` now `8/8` after `248c89c`)**
- Sharp stability (`win32`, `concurrency: 1`): **`40/40` PNGs, `0` failures**, RSS `57 MB → 105 MB`
- Garden Crafted live read-only pilot: **`200 OK`**, `39` posts reported, `3/3` PNG renders with `3/3` unique pHashes
- Standalone clean-PATH test on exact latest `PinPilot_FINAL_Windows.zip`: **`READY in 7s` → `FIRST_LAUNCH_OK` (`creatives=3, pngBytes=1330947`) → `READY in 2s` → `SECOND_LAUNCH_OK` → clean stop**

---

## 14. Verified Release Archives & SHA-256 Checksums

| Archive | Size (bytes) | SHA-256 | Location |
| --- | ---: | --- | --- |
| `PinPilot_KEEP_2026-12-30.zip` | `290,039,164` | `FEA181ED2D2FE432DAE9E2BC26C2B2F1A384E775BB4738248423B82590732A7B` | Root *(Master KEEP Backup — DO NOT DELETE)* |
| `PinPilot_FINAL_Windows.zip` | `283,872,420` | `262C8C2A9FDCC35D986821F97A60CC0D8E1D8C1395B877450B33B33A6628801E` | Root *(Latest Verified Windows Standalone)* |
| `PinPilot_FINAL_Source.zip` | `5,257,890` | `D064F75BB73410C6611E31133877CE5DE6CD006C6183B46E0A218C9FA6E0945C` | Root *(Sanitized Source — 0 secret leaks)* |
| `PinPilot_WP_Connector_Plugin.zip` | `6,490` | `E9516F0F354B1533CD0DC40F3E1027CEC085D6C9FF259A4118D968E8ACF5BBD1` | Root *(Optional WP Plugin v1.1.0)* |

**Latest Local Git Commits (NOT pushed):**
- `248c89c` — Fix `resolvePinReadRoot` full `/uploads` path in WP Connector API/worker & clarify live delivery UI
- `92c78ef` — Fix WP Connector `PAUSE_KEY` fail-closed, explicit acks, auto-schedule worker, Creatives delivery modal
- `230617a` — Optional WordPress Connector v1.1 (real PNG upload, encrypted pairing, per-board RSS, UI, guides)
- `8295662` — Initial additive WordPress Connector (migration 14) + cross-method dedup
- `29fdde3` — Phases 10–20, Pin Storage, multi-drive `version: 2` backup, Sharp stability, final QA

---

## 15. Garden Crafted Pilot & Multi-Website Strategy

- **Verified Live Endpoints:** `https://gardencrafted.online/`, `/feed/`, `/wp-sitemap.xml`, `/wp-json/wp/v2/posts` (`39` posts reported on 29 Dec 2026).
- **Recommended Rollout:** Start with **1 site** (`gardencrafted.online`) in dry-run, verify Pin quality & destination links, then pilot **5–10 sites** with conservative daily caps (`10–15` pins/account/day) before scaling further.

---

## 16. Documentation Map

- **Active Root Docs (Keep & Read First):**
  - `PROJECT_MEMORY.md` *(this file — complete engineering memory)*
  - `README.md` *(repo overview)*
  - `OWNER_SETUP_GUIDE.md` *(practical daily setup & WP/RSS guide)*
  - `PinPilot_Roman_Urdu.html` *(offline Zero-to-Hero Roman Urdu interactive guide)*
  - `CLEANUP_REPORT.md` *(exact file move/merge/delete ledger & storage saved)*
- **Active `docs/`:**
  - `docs/PinPilot_User_Guide.html` *(screenshot-rich visual HTML guide)*
  - `docs/MASTER_SPEC.md` *(single canonical spec)*
  - `docs/PROJECT_HISTORY.md` *(merged Phases 0–20, audits, status & release history)*
  - `docs/SYSTEM_REFERENCE.md` *(merged architecture, ERD, API, security, risk, runbook)*
  - `docs/audit/RECOVERY.md` *(offline backup/restore reference)*
- **Preserved Raw Archives (Zero Loss):**
  - `docs/archive/raw/` *(original historical root & audit docs)*
  - `docs/archive/prompts/` *(original AI briefs & prompts)*
  - `docs/archive/reports/` *(original M1–M7 development reports)*
  - `backups/docs-backup-2026-12-30/` *(SHA-256 verified pre-cleanup snapshot)*

---

## 17. Future AI Developer Continuation Prompt

Copy and paste this to any future AI developer (ChatGPT, Claude, Antigravity, Codex):

```text
You are resuming work on PinPilot AI at c:\Users\Ali\Desktop\pintrest (branch: master, latest commit: 248c89c).
First, read PROJECT_MEMORY.md completely, then check OWNER_SETUP_GUIDE.md and docs/SYSTEM_REFERENCE.md as needed.
Important rules:
- Preserve all existing publishing methods (Official Pinterest API, existing RSS, CSV Export, Sandbox, local/D-drive Pin Storage, Cloudflare R2, and optional WordPress Connector v1.1).
- Keep DRY_RUN_DEFAULT=true and PINTEREST_DRY_RUN=true unless I explicitly ask to enable live publishing.
- Never delete user data, generated Pins, migrations, regression tests, or PinPilot_KEEP_2026-12-30.zip.
- Never commit secrets or large ZIPs, and do not push to GitHub unless I ask.
- Verify changes with pnpm lint, pnpm build, and relevant Vitest suites (and scripts/run-full-suite.ps1 for DB/Redis changes).
My next task is: [DESCRIBE YOUR TASK HERE]
```
