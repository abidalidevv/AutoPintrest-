# PinPilot AI — Complete Project Knowledge Base (For ChatGPT Project: "Abid ppinterest")

> **Purpose of this Document:** Attach this file inside the **"Abid ppinterest"** ChatGPT Project so ChatGPT has an accurate, verified engineering reference for the entire codebase, architecture, API routes, database schema, security rules, standalone Windows packaging, current features, and planned upgrades.
> **Owner / Main Admin:** Abid Ali (`owner@pinpilot.local` / `admin@pinpilot.ai`)  
> **Target First Website:** `https://gardencrafted.online/` (*Garden crafted — Home Garden & Plant Care*)  
> **Release Baseline (29 Dec 2026):** Phases 0–20 + ChatGPT Final Check + `Settings → Pin Storage` + Multi-Drive `version: 2` Backup + Windows Sharp `concurrency(1)` Stability (`48/48` Vitest suites, `358/358` tests, `8/8` lint, `10/10` build, `39` Prisma models, `13` migrations). See `FINAL_RELEASE_REPORT.md` & `OWNER_SETUP_GUIDE.md`.

---

## 1. Executive Summary — What PinPilot AI Is

**PinPilot AI** is a self-hosted, multi-account **Pinterest Content & Revenue Operations Platform** built as a pnpm + Turborepo TypeScript monorepo. It automates the full organic traffic loop for content websites (WordPress, RSS/Atom feeds, XML Sitemaps):

1. **Ingest** articles cleanly via WordPress REST / RSS / HTML extraction behind an OWASP SSRF guard.
2. **Synthesize** diverse Pinterest Pin angles, titles, descriptions, hashtags, and alt-text using multi-provider AI failover (`Auto`, `Groq`, `Cerebras`, `OpenRouter`, `Gemini`, `OpenAI`) with multi-key round-robin pooling (`ApiKeyPool`) or deterministic offline ideation.
3. **Render** `1000x1500` (2:3 vertical) high-resolution PNG Pins locally via Sharp + SVG templates (8 built-in templates) layered over 9 stock/public imagery adapters or curated photos.
4. **Enforce Quality & Safety** via a 7-dimension Quality Gate, Human Review Queue, Automation Rules, 24-hour URL spacing planner, per-account warm-up limits, and per-account Circuit Breakers.
5. **Dispatch & Export** to multiple connected Pinterest Business accounts via official **Pinterest API v5** (BullMQ rate-limited workers) or generate Pinterest Bulk CSV Export Packs.
6. **Attribute Profit** by reconciling Pinterest outbound clicks with Google Analytics 4 (`GA4`) sessions, AdSense revenue, and AI token costs in an Attribution Ledger.

> **Important Note on ChatGPT Plus vs. OpenAI API (`OPENAI_API_KEY`):**
> A paid ChatGPT subscription (Plus/Pro/Team) covers using ChatGPT on `chatgpt.com` (including this **Abid ppinterest** project), whereas automated backend LLM calls inside PinPilot AI require an API key from `https://platform.openai.com/api-keys` (separate API billing) or a free-tier `GEMINI_API_KEY` from `https://aistudio.google.com/apikey`.

---

## 2. Tech Stack & Monorepo Structure

- **Package Manager & Orchestrator:** `pnpm` workspaces + **Turborepo 2.x**, TypeScript 5.7+
- **Frontend (`apps/web`):** Next.js 15 (App Router), React, Tailwind CSS, TanStack React Query, Recharts, Lucide Icons. Includes same-origin Next.js rewrites (`/api/:path*` and `/uploads/:path*`) to proxy seamlessly to the API server across `localhost` and LAN IPs.
- **Backend API (`apps/api`):** NestJS 11 (`@nestjs/platform-express`), Swagger/OpenAPI (`/api/docs`), RFC 7807 `ProblemDetailsFilter`, global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`), prefix `/api/v1`.
- **Background Worker (`apps/worker`):** Persistent BullMQ daemon running 3 queue consumers (`pin-generation`, `pin-publishing`, `analytics-sync`) + periodic orphan reconciler (`WorkerEngine`).
- **Database (`packages/database`):** PostgreSQL 16 + Prisma ORM 6.x (39 models, 7 enums across 13 migrations).
- **Queue / Coordination (`Redis`):** Redis 7/8 + BullMQ (also stores persistent emergency `PAUSE ALL` flag & live runtime settings).
- **Shared Workspace Packages:**
  - `packages/config` — Zod-validated environment configuration + canonical monorepo root, `.env`, `uploads`, and Redis option resolvers.
  - `packages/shared` — TypeScript DTOs, enums, Zod schemas, `EncryptionService` (AES-256-GCM), `Abid Ali` owner seed defaults.
  - `packages/ai` — Multi-key `ApiKeyPool` (round-robin + 429 cooldown), `Groq`, `Cerebras`, `OpenRouter`, `Gemini`, and `OpenAI` text adapters + `Auto` failover cascade + `$0` `offline` deterministic mode, `OpenAI` image adapter, `BulkTopicIdeator`, grounded 7-axis `QualityGate` with topic-relevance & exact batch reconciliation, `AutomationRules` evaluator, `WinnerLoop`, `CostTracker`, and 9-provider `StockPhotoService` (`Pexels`, `Unsplash`, `Pixabay`, `Wikimedia Commons`, `Openverse`, `NASA Image Library`, `Flickr`, `Freepik`, `Curated Offline Pool`).
  - `packages/pin-render` — Editorial Sharp/SVG composite renderer (`1000x1500` full, `300x450` card thumb, `160x240` narrow mobile preview) with bundled `NotoSans-Bold` / `NotoSerif-Bold`, WCAG contrast enforcement, per-site isolated Brand Kits, and **8 template families** (`editorial-cover`, `arch-frame`, `gallery-print`, `frosted-panel`, `three-photo-mosaic`, `editorial-cheat-sheet`, `two-photo-comparison`, `photo-strip`).
  - `packages/integrations` — OWASP SSRF guard (`ssrf-guard.ts`), HTML `extractor.ts`, `WordPressClient`, `RssParser`, `PinterestClient` (v5), `SlotPlanner`, `planAutopilotRoundRobin` (randomized domain interleaving + 24h URL cooldown + daily safe caps), `RateLimiter`, Redis-synced `CircuitBreaker`, `Reconciler`.
  - `packages/analytics` — `UtmBuilder`, `GoogleAnalytics` (GA4) & `AdSense` clients, `PinterestAnalyticsClient`, `AttributionLedger`, `UnitEconomics`.

---

## 3. Database Schema Summary (`packages/database/prisma/schema.prisma`)

- **Enums:** `UserRole`, `PlatformType`, `ApprovalMode` (`MANUAL_REVIEW` Mode A, `QUALITY_GATED` Mode B, `FULL_WORKFLOW` Mode C Zero-Manual Autopilot), `AccessTier` (`NOT_CONNECTED` / `TRIAL_SANDBOX` / `STANDARD`), `PinStatus`, `BatchStatus`, `JobStatus`.
- **Auth & Auditing:** `User`, `Session`, `AuditLog`.
- **Content Ingestion:** `Website`, `WebsiteCredential`, `WebsiteSync`, `Article`, `ArticleVersion`, `Niche`, `Campaign`.
- **Pinterest Integration & External Delivery:** `PinterestAccount`, `PinterestOAuthState`, `EncryptedToken` (AES-256-GCM), `Board`, `BoardMapping`, `SiteFeed`, `ExternalDelivery`.
- **AI & Rendering:** `ArticleAnalysis`, `PinConcept`, `PinCreative`, `GenerationBatch`, `MediaAsset`, `QualityCheck`.
- **Scheduling & Dispatch:** `Pin`, `ScheduledJob`, `JobAttempt`, `PublishLog`.
- **Analytics & Automation:** `GoogleAccount`, `EncryptedGoogleToken`, `PinterestAnalyticsDaily`, `WebsiteAnalyticsDaily`, `PageAnalyticsDaily`, `AdSenseReport`, `PinAttributionDaily`, `CostRecord`, `AutomationRule`, `AutomationRun`, `ApiHealthEvent`.

---

## 4. Complete Web Dashboard Routes (`apps/web/src/app` — 16 Screens)

1. `/login` — Argon2id owner sign-in (single-owner session access; first-run password is generated uniquely per machine in standalone mode or set via `INITIAL_ADMIN_PASSWORD`).
2. `/` — Overview Dashboard (KPI cards, active campaigns, platform health & safety, recent creatives).
3. `/websites` — Website Manager (`Add Website` with 1-click **Auto-Detect**, `Bulk Import (Up to 100)` domains, `Import URL`, `Sync` with XML Sitemap fallback, plus **`UrlStatusPill`** dot probing URLs via `POST /websites/probe-url`).
4. `/articles` — Article Library with search, website filter, extracted headings/word counts, and `Analyze`.
5. `/niches` — Niche & Brand Voice Manager with **AI Auto-Fill** from any connected website or topic hint (manual override preserved).
6. `/campaigns` — Campaigns (`Mode A` Manual Review / `Mode B` Quality-Gated / `Mode C FULL_WORKFLOW` 24/7 Autopilot), bulk generation batches (`1` to `1000+`), multi-provider engine picker (`Auto`, `Groq`, `Cerebras`, `OpenRouter`, `Gemini`, `OpenAI`), copyable **RSS Auto-Publish Feed** URL per campaign, live batch monitor, and **`UrlStatusPill`** on Destination URL.
7. `/pinterest` — Multi-Account Pinterest API v5 OAuth, in-UI **App ID / Secret** persistence, **Direct Access Token / Auth Code** connect, Local Sandbox Connect, board sync, copyable global **RSS Auto-Publish Feed** URL, and Redis-synced per-account `CircuitBreaker` state.
8. `/studio` — AI Content Studio (select article, choose pin count slider, multi-provider AI engine picker, `Analyze Only`, `Generate Distinct Pins`, preview `1000x1500` PNGs, quick `Approve`).
9. `/review` — Human Quality Review Queue (`DRAFT` + `NEEDS_REVIEW` count badge in sidebar; keyboard shortcuts `A` = Approve, `R` = Reject).
10. `/creatives` — Creative Asset Library (filter/search, grid/list, bulk `Mark Reviewed`, `Select for Publishing`, `Approve`, `Schedule (N)` modal with Account + Board + Start Date/Time + Spacing Minutes, `Regenerate`, `Reject`, `Archive`).
11. `/calendar` — Weekly Publishing Calendar slots + real Pinterest Bulk **CSV Export Pack** download.
12. `/queue` — Live BullMQ Publishing Queue with Redis-backed emergency `PAUSE ALL / RESUME ALL`, 1-click `Run Autopilot Round-Robin`, `Publish Now`, and `Cancel`.
13. `/automation` — Automation Rules & Winner Loop (`+ New Rule`, `Run Once`, Toggle, Delete).
14. `/analytics` — Google GA4 + AdSense Connect (OAuth & Sandbox), website mappings, outbound clicks vs sessions vs revenue attribution ledger.
15. `/integrations` — Live gateway health tester (`Test All Connections`), API quotas, and Circuit Breaker status.
16. `/settings` — Live Engine Telemetry (`Refresh`), Multi-Key AI Text Provider Pools (`Groq`, `Cerebras`, `OpenRouter`, `Gemini`, `OpenAI`) with per-provider live **`Test Key`** button, **Cloudflare R2 Public HTTPS Base URL** (`r2PublicUrl`), 5 configurable Stock Photo API keys (`Pexels`, `Unsplash`, `Pixabay`, `Flickr`, `Freepik`) + zero-key `Wikimedia`/`Openverse`/`NASA` in `Test Connection & Preview`, and `Save All Settings`.

---

## 5. REST API Endpoints (`apps/api/src/controllers`, Base: `/api/v1`)

- **Health:** `GET /health`, `GET /health/ready`
- **Auth:** `POST /auth/login` (sets `HttpOnly` `pinpilot_session` cookie), `POST /auth/logout`, `GET /auth/me`, `POST /auth/register` (`OWNER` only)
- **Websites:** `GET /websites`, `POST /websites`, `POST /websites/auto-detect`, `POST /websites/bulk-import`, `POST /websites/probe-url` (SSRF-guarded live link check), `GET /websites/:id`, `PATCH /websites/:id`, `DELETE /websites/:id`, `POST /websites/:id/sync`, `POST /websites/:id/import-url`
- **Articles:** `GET /articles`, `GET /articles/:id`, `POST /articles/:id/analyze`
- **Niches:** `GET /niches`, `POST /niches`, `POST /niches/auto-fill`, `GET /niches/:id`, `PATCH /niches/:id`, `DELETE /niches/:id`
- **Campaigns:** `GET /campaigns`, `POST /campaigns`, `GET /campaigns/:id`, `PATCH /campaigns/:id`, `POST /campaigns/:id/pause`, `POST /campaigns/:id/resume`, `POST /campaigns/:id/generate`, `GET /campaigns/:id/batches`, `GET /campaigns/:id/batches/:batchId`, `DELETE /campaigns/:id`
- **Creatives:** `GET /creatives`, `POST /creatives/bulk-select`, `POST /creatives/bulk-action`, `GET /creatives/:id`, `PATCH /creatives/:id`, `POST /creatives/:id/review`, `POST /creatives/:id/select`, `POST /creatives/:id/approve`, `POST /creatives/:id/reject`, `POST /creatives/:id/archive`, `POST /creatives/:id/regenerate`
- **Pinterest & Public RSS Feeds:** `GET /integrations/pinterest/status`, `GET /integrations/pinterest/connect`, `POST /integrations/pinterest/credentials`, `POST /integrations/pinterest/connect-token`, `GET|POST /integrations/pinterest/callback`, `GET /integrations/pinterest/accounts`, `POST /integrations/pinterest/accounts/:id/sync-boards`, `POST /integrations/pinterest/sync-boards`, `DELETE /integrations/pinterest/accounts/:id`, `POST /integrations/pinterest/accounts/:id/disconnect`, `GET /feeds/pinterest/all.xml`, `GET /feeds/pinterest/:campaignId.xml`
- **Publishing:** `POST /publishing/schedule`, `POST /publishing/autopilot-run`, `GET /publishing/queue`, `GET /publishing/calendar`, `POST /publishing/:id/cancel`, `POST /publishing/:id/publish-now`, `GET /publishing/status`, `POST /publishing/pause-all`, `POST /publishing/resume-all`, `POST /publishing/export-pack`
- **Automation:** `GET /automation-rules`, `POST /automation-rules`, `POST /automation-rules/:id/toggle`, `POST /automation-rules/:id/run`, `DELETE /automation-rules/:id`
- **Analytics & Google:** `GET /analytics/overview`, `GET /analytics/timeseries`, `GET /analytics/attribution-ledger`, `GET /analytics/top-pins`, `GET /analytics/top-campaigns`, `POST /analytics/sync`, plus `/integrations/google/*` OAuth, GA4 property & AdSense mapping endpoints.
- **Settings:** `GET /settings`, `GET /settings/telemetry`, `PATCH /settings`, `POST /settings/test-stock`, `POST /settings/test-ai`

---

## 6. Security, Concurrency & Reliability Guardrails

- **Token Encryption at Rest:** Pinterest & Google OAuth tokens encrypted with **AES-256-GCM** (96-bit random IV + 128-bit auth tag via `TOKEN_ENCRYPTION_KEY`).
- **Password & Session Security:** **Argon2id** hashing (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 4`) + 256-bit DB-backed session tokens (`AuthService.sessions` capped with FIFO & expiry eviction).
- **OWASP SSRF Guard:** DNS pre-resolution blocking loopback (`127.0.0.1`), RFC1918 private networks (`10/8`, `172.16/12`, `192.168/16`), and cloud metadata IPs (`169.254.169.254`); max 3 redirects.
- **Multi-Account Isolation:** Deterministic SHA-1 sandbox account suffixes (no collision when connecting multiple sandbox Pinterest/Google accounts), tenant ownership checks on every DB query, idempotent publish keys (`accountId:boardId:creativeId`), and Redis-synchronized per-account `CircuitBreaker` (`OPEN` / `HALF_OPEN` / `CLOSED`) shared between `apps/worker` and `apps/api`.
- **Anti-Spam Slot Planner (`SlotPlanner` & `planAutopilotRoundRobin`):** 24h identical-URL spacing buffer per account, randomized multi-domain round-robin rotation (`Domain 1 -> ... -> Domain N`), jittered dispatch delays, and age-based daily safe caps.

---

## 7. Environment Variables (`.env.example`)

- **Core:** `NODE_ENV`, `PORT` (`4000`), `WEB_PORT` (`3000`), `APP_URL`, `API_URL`, `NEXT_PUBLIC_API_URL`
- **Data Stores:** `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`, `DATABASE_URL`, `REDIS_PORT`, `REDIS_URL`
- **Security:** `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`
- **Pinterest & Google:** `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET`, `PINTEREST_REDIRECT_URI`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
- **AI & Stock:** `GROQ_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `DEFAULT_TEXT_PROVIDER` (`auto` default), `DEFAULT_IMAGE_PROVIDER`, `DEFAULT_IMAGE_SOURCE`, `PEXELS_API_KEY`, `UNSPLASH_ACCESS_KEY`, `PIXABAY_API_KEY`, `FLICKR_API_KEY`, `FREEPIK_API_KEY`, `STOCK_PHOTO_PROVIDER`, `STOCK_CACHE_TTL_MINUTES`, `MAX_CONCURRENT_RENDERS`, `PARALLEL_STOCK_SEARCH`
- **Storage & Operations:** `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_ENDPOINT`, `R2_PUBLIC_URL`, `DRY_RUN_DEFAULT`, `ENABLE_AUTO_APPROVAL`, `MONTHLY_AI_BUDGET_USD`

---

## 8. Standalone Zero-Install Windows Edition

PinPilot AI can be packaged as a zero-dependency Windows bundle (`PinPilot_Standalone/` & `PinPilot_Standalone.zip`):
- Bundles portable `Node.js`, stripped `PostgreSQL 16.16` (port `5433`), portable `Redis 8.12.1` (port `6380`), Visual C++ Runtime DLLs (`vcruntime140*.dll`, `msvcp140*.dll`), flat zero-symlink `node_modules` with prebuilt `win32-x64` `.node` addons, exported `schema.sql`, compiled `seed.cjs`, and pre-built `api` / `worker` / `web`.
- Launched via `START_STANDALONE.bat` (strict CRLF, isolated `PATH`, error exit code `1` + `data/logs/launcher-error.log`) and stopped cleanly via `STOP_STANDALONE.bat`.

---

## 9. Active Owner Setup & Next Planned Enhancements

- **Owner's Live Website Verified (`gardencrafted.online`):**
  - Base URL: `https://gardencrafted.online`
  - RSS Feed: `https://gardencrafted.online/feed/` (`200 OK`)
  - WordPress Sitemap: `https://gardencrafted.online/wp-sitemap.xml` (`200 OK`)
  - WP REST Posts: `https://gardencrafted.online/wp-json/wp/v2/posts` (`200 OK`)
  - Brand Accent: `#345553` / `#134e4a` (dark teal green)
- **Pinterest Developer Status:** Owner has created a Pinterest Business account and is on `https://developers.pinterest.com/apps/` (`Connect app` -> Trial tier gives `1,000 calls/day`, visible to creator only until upgraded to Standard Access).
- **Completed Platform Automation Upgrade (December 2026):**
  1. Website Auto-Detect (`POST /websites/auto-detect`), full XML Sitemap fallback inside `syncWebsite`, and Bulk 100-Website Auto-Detect Importer (`POST /websites/bulk-import`), keeping all inputs manually editable.
  2. Create Niche AI Auto-Fill (`POST /niches/auto-fill`) from connected website/articles or topic hint (manual override preserved).
  3. In-UI Pinterest `App ID / Secret` (`POST /integrations/pinterest/credentials`), Direct Access Token / OAuth Code connection (`POST /integrations/pinterest/connect-token`), verified-domain **Public RSS Auto-Publish Feed** (`GET /feeds/pinterest/site/:feedId.xml`, bounded up to 5,000 items, fail-closed on emergency Pause), and 2-step preview/confirm **CSV Export Pack**.
  4. **Explicitly Gated Mode C (`FULL_WORKFLOW`) Sandbox & Auto-Drafts:** Prepares review-gated drafts from new article versions (`Phase 11`), renders per-site Brand Kit 8-family editorial Pins (`Phase 15`), and runs explicit owner-consented **Mode C Sandbox** dry-run scheduling only (`DRY_RUN_DEFAULT=true`, never auto-publishes live without owner selection/consent). Also includes sample-gated analytics recommendations (`Phase 17`) and 100-site × 100-article × 1,000-account × 1M candidate capacity + chaos hardening (`Phase 18`).
  5. Multi-key `ApiKeyPool` (round-robin + 429 cooldown across comma-separated keys), extra free AI/image providers (`Groq`, `Cerebras`, `OpenRouter`, `Openverse`, `NASA Image Library`), live per-provider **`Test Key`** buttons in `/settings`, and `R2_PUBLIC_URL` HTTPS rewrite support.

---

## 10. How ChatGPT Should Assist in This Project ("Abid ppinterest")

When helping **Abid Ali** inside this ChatGPT Project:
1. Tailor Pinterest titles, pin angles, hooks, board structures, and SEO keywords specifically to **Garden Crafted** (`https://gardencrafted.online/`) and upcoming niche blogs.
2. Respect Pinterest API v5 constraints (Trial vs Standard tier visibility, 2:3 vertical 1000×1500 creative layout, HTTPS public image requirement for live publishing, warm-up & anti-spam spacing across domains/accounts).
3. Never suggest pasting unverified secrets into git-tracked files or running duplicate scraping on domains; prefer high-CTR distinct headline/visual angles pointing cleanly to evergreen blog posts.
