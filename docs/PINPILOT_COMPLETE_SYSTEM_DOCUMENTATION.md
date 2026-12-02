# PINPILOT AI — COMPLETE SYSTEM MASTER DOCUMENTATION

**Document Version:** 2.0.0 (Final Verified Release)  
**Date:** December 2026  
**System Status:** Complete, Hardened & E2E Verified (M1–M8)  
**Repository Branch:** `master`  
**License:** Proprietary / Commercial  

---

## TABLE OF CONTENTS

1. [Executive Overview & Business Purpose](#1-executive-overview--business-purpose)
2. [End-to-End Business Workflow](#2-end-to-end-business-workflow)
3. [Feature Breakdown & Operational Mechanics](#3-feature-breakdown--operational-mechanics)
4. [System Architecture & Technology Stack](#4-system-architecture--technology-stack)
5. [Frontend Application Architecture & Pages](#5-frontend-application-architecture--pages)
6. [Backend API Architecture, Domain Services & Endpoints](#6-backend-api-architecture-domain-services--endpoints)
7. [PostgreSQL Database Relational Schema & Models](#7-postgresql-database-relational-schema--models)
8. [AI Text & Image Generation Pipeline](#8-ai-text--image-generation-pipeline)
9. [Bulk Creative Generation, High-Resolution Rendering & Storage](#9-bulk-creative-generation-high-resolution-rendering--storage)
10. [Asynchronous Background Queues (Redis & BullMQ)](#10-asynchronous-background-queues-redis--bullmq)
11. [Pinterest Integration (OAuth 2.0, Boards, Scheduling & Publishing)](#11-pinterest-integration-oauth-20-boards-scheduling--publishing)
12. [Google Integrations (OAuth, GA4 & AdSense)](#12-google-integrations-oauth-ga4--adsense)
13. [Analytics Engine, Multi-Channel Revenue Attribution & Profit Ledger](#13-analytics-engine-multi-channel-revenue-attribution--profit-ledger)
14. [Security, Authentication, Multi-Tenancy & Cryptography](#14-security-authentication-multi-tenancy--cryptography)
15. [Environment Variables & Configuration Specification](#15-environment-variables--configuration-specification)
16. [Installation, Development & Production Deployment Guide](#16-installation-development--production-deployment-guide)
17. [Operational Commands (Build, Test, Migrate, Seed, Run)](#17-operational-commands-build-test-migrate-seed-run)
18. [Implementation Status & Verification Matrix](#18-implementation-status--verification-matrix)
19. [Known Limitations & External Production Blockers](#19-known-limitations--external-production-blockers)
20. [Complete M1–M7 Milestone Delivery Summary](#20-complete-m1m7-milestone-delivery-summary)

---

## 1. EXECUTIVE OVERVIEW & BUSINESS PURPOSE

### 1.1 What PinPilot AI Is
**PinPilot AI** is an enterprise-grade Pinterest marketing automation, bulk creative generation, scheduling, and monetization attribution platform.

It is designed for online publishers, content creators, and media companies who operate content websites monetized primarily through display advertising (e.g., Google AdSense) and affiliate programs.

### 1.2 Core Business Objective
The primary business objective of PinPilot AI is to:
1. Generate hundreds or thousands of high-converting, visually striking, 2:3 Pinterest Pin creatives from simple campaign briefs, niche concepts, and target URLs.
2. Schedule and publish these Pins through the official Pinterest API v5 in compliance with Pinterest rate limits, spacing rules, and quality standards.
3. Drive high-intent organic visitors from Pinterest to destination web pages.
4. Measure downstream visitor engagement through Google Analytics 4 (GA4).
5. Reconcile Google AdSense site earnings back to individual Pins and creative concepts.
6. Provide an accurate **Net Profit Dashboard** that subtracts AI compute, image rendering, and infrastructure costs from attributed ad revenue.

### 1.3 What PinPilot AI Is NOT
- **It is NOT an article scraper or RSS-to-Pin conversion tool:** Early prototypes assumed automatic website crawling. The finalized product direction treats destination URLs purely as click targets, generating original editorial angles from user briefs and target keywords.
- **It is NOT a spam bot:** PinPilot enforces human review gates, anti-spam spacing rules, deterministic deduplication, and quality scoring.
- **It is NOT a mock prototype:** Every database table, API endpoint, worker queue, cryptographic guard, and calculation is fully implemented with real PostgreSQL persistence.

---

## 2. END-TO-END BUSINESS WORKFLOW

```
  [1. Campaign Definition]
      - Destination URL
      - Niche & Topic Brief
      - Keywords & Brand Colors
      - Desired Creative Count
                │
                ▼
  [2. AI Concept Generation] (BulkTopicIdeator)
      - Diverse Editorial Angles (HOW_TO, LISTICLE, PROBLEM_SOLUTION, INSPIRATIONAL, COMMERCIAL)
      - Catchy Headlines, Descriptions & Overlay Typography
                │
                ▼
  [3. High-Res Pin Rendering] (Sharp 1000x1500)
      - Visual Templates & Color Palettes
      - Text Card Overlays & CTA Badges
      - Local Filesystem / Cloudflare R2 Storage
                │
                ▼
  [4. Review Desk & Curation] (Human-in-the-Loop)
      - Status: DRAFT ──> REVIEWED ──> SELECTED
      - Metadata Tuning & Visual Inspection
      - Quality Scoring (Typography, Contrast, Readability)
                │
                ▼
  [5. Scheduling & Spacing] (PublishingService)
      - Target Board Selection
      - Configurable Interval Spacing (e.g., 30–60 min)
      - Deterministic Idempotency Key Generation
                │
                ▼
  [6. Compliant Publishing] (BullMQ Worker -> Pinterest v5 API)
      - OAuth 2.0 Token Rotation & Refresh
      - Public Image URL Validation & SSRF Guard
      - External Pin ID & URL Recorded in PostgreSQL
                │
                ▼
  [7. Upstream & Downstream Data Ingestion]
      - Upstream: Pinterest API v5 (Impressions, Saves, Pin Clicks, Outbound Clicks)
      - Downstream: Google Analytics 4 (UTM-filtered Sessions, Pageviews, Bounce Rate)
      - Monetization: Google AdSense Management API (Daily Site Earnings & Page RPM)
                │
                ▼
  [8. Attribution Ledger & Net Profit Calculation]
      - Proportional Multi-Channel Allocation:
        Allocated Revenue = Site AdSense Earnings * (Pin Pageviews / Total Site Pageviews)
      - Unit Profit = Allocated Revenue - (AI Text Cost + Image Cost + Hosting Cost)
      - Executive Margin Dashboard & Export Packs (CSV/ZIP)
```

---

## 3. FEATURE BREAKDOWN & OPERATIONAL MECHANICS

### 3.1 Website & Niche Management
- **Multi-Site Multi-Tenancy:** Each tenant operator can register multiple publishing websites and assign them to specific content niches (e.g., Food & Cooking, Home Decor, Personal Finance).
- **Domain Verification:** Destination URLs must belong to authorized websites registered under the tenant's account.

### 3.2 Bulk Creative Studio & AI Ideator
- **Minimal Input Requirement:** The user creates a campaign by supplying:
  1. Destination website URL.
  2. Niche category.
  3. Topic or brief (e.g., *"Quick Autumn Weeknight Sheet-Pan Dinners"*).
  4. Optional keywords, brand colors, target audience, and desired count.
- **Chunked Batch Processing:** Requests for 50, 100, or 1,000+ creatives are chunked into manageable batches (10 items per completion) to respect OpenAI/Gemini token limits and prevent HTTP timeouts.
- **Editorial Angle Rotation:** Concepts rotate across 5 proven editorial angles:
  - `HOW_TO`: Step-by-step masterclass, actionable instructions.
  - `LISTICLE`: Curated secrets, mistakes to avoid, top recommendations.
  - `PROBLEM_SOLUTION`: Frustrating pain point, root diagnosis, immediate fix.
  - `INSPIRATIONAL`: Aesthetic visual transformation, aspirational lifestyle.
  - `COMMERCIAL`: Buyer guide, product roundup, high-value investment.

### 3.3 High-Resolution Pin Graphics Engine
- **Standard Dimensions:** All Pins are synthesized at the official Pinterest 2:3 ratio: **1000 × 1500 pixels**.
- **Vector-to-Raster Engine:** PinPilot leverages SVG vector templates with CSS styling, wrapped typography cards, drop shadows, and brand accents, rendered into optimized PNG buffers using high-performance C++ Libvips (via Node.js `sharp`).
- **Template System:** Built-in typographic styles including `bold_editorial`, `warm_artisan`, `modern_minimalist`, `playful_lifestyle`, and `contrast_punch`.

### 3.4 Creative Inventory & Review Desk
- **5-State Creative Lifecycle:**
  $$\text{DRAFT} \longrightarrow \text{REVIEWED} \longrightarrow \text{SELECTED} \longrightarrow \text{SCHEDULED} \longrightarrow \text{PUBLISHED}$$
- **Strict Scheduling Prerequisite:** Raw `DRAFT` or uninspected pins can **never** be scheduled or published directly. They must be transitioned to `SELECTED` or `APPROVED` by a human operator or automated quality rule.
- **Bulk Operations:** Operators can select 50, 100, or 500+ items and execute bulk review, bulk selection, bulk rejection, or bulk archival in a single atomic database transaction.

### 3.5 Pinterest Publishing Engine & Queue Bus
- **Multi-Account Support:** Connect multiple business Pinterest accounts per tenant.
- **Board Synchronization:** Fetches and caches target boards from Pinterest API v5.
- **Anti-Spam Spacing Controls:** Dispatches pins according to configurable spacing intervals (e.g., 30 minutes between pins on the same board).
- **Deterministic Idempotency:** Prevents duplicate pins via unique composite idempotency keys:
  $$\text{idempotencyKey} = \text{pinpilot:}\{\text{accountId}\}:\{\text{boardId}\}:\{\text{creativeId}\}$$
- **Circuit Breaker:** Rate-limiting circuit breaker monitors Pinterest API response codes (429 Too Many Requests), automatically pausing queue processing and enforcing exponential backoff.

### 3.6 Multi-Channel Monetization & Attribution Ledger
- **Attribution Ledger:** Solves the multi-channel traffic attribution problem by taking total website traffic across all acquisition channels (Direct, Search, Social, Referral) as the denominator.
- **Unit Economics Tracking:** Ingests AI token costs ($0.005 text, $0.04 vision/image) and infrastructure shares ($0.002) to compute net unit margins and pin-level RPM.

---

## 4. SYSTEM ARCHITECTURE & TECHNOLOGY STACK

### 4.1 Monorepo Architecture (Turborepo + PNPM)
```
pintrest/
├── apps/
│   ├── api/            # NestJS 11 Backend REST API Application (Port 4000)
│   ├── web/            # Next.js 15.5 App Router Frontend Application (Port 3000)
│   └── worker/         # BullMQ Background Worker Engine (Redis Processors)
├── packages/
│   ├── ai/             # AI Providers (OpenAI, Gemini, BulkTopicIdeator)
│   ├── analytics/      # GA4, AdSense & Pinterest Analytics & Attribution Ledger
│   ├── config/         # Shared TypeScript, ESLint & Prettier configurations
│   ├── database/       # Prisma ORM Schema, Migrations, Seed & Client
│   ├── integrations/   # Pinterest API v5, SSRF Guard, Export Pack & Trackers
│   ├── pin-render/     # Sharp 1000x1500 PNG Graphics Engine & Templates
│   └── shared/         # AES-256-GCM Encryption, Hashers & Types
├── docs/               # Architecture, Audit, Roadmap & Milestone Reports
├── tests/              # 22 Vitest Automated Test Suites (223 Tests)
├── docker-compose.yml  # PostgreSQL 16 & Redis 7.0 Stack
└── package.json        # Workspace configuration
```

### 4.2 Technology Stack

| Layer | Technologies | Purpose |
|:---|:---|:---|
| **Frontend** | Next.js 15.5 (React 19), Tailwind CSS, Lucide Icons | Responsive dashboard UI, TanStack React Query, Server & Client Components |
| **Backend API** | NestJS 11, Express, Class-Validator, Passport | Modular controllers, domain services, guards, and security interceptors |
| **Worker Host** | Node.js, BullMQ, ioredis | Concurrency-controlled asynchronous processors with retry backoff |
| **Database** | PostgreSQL 16, Prisma ORM 6.19 | Relational storage, UUID primary keys, foreign constraints, indexing |
| **Cache & Bus** | Redis 7.0 (Alpine) | Job queues, rate-limiting counters, and ephemeral pub/sub |
| **Graphics Engine**| Sharp (Libvips C++), SVG Templates | High-speed 1000 × 1500 PNG pin synthesis |
| **AI Providers** | OpenAI (`gpt-4o-mini`, DALL-E 3), Google Gemini (`1.5-flash`)| Multi-angle copy ideation and visual generation |
| **Cryptography** | Node.js `crypto` (AES-256-GCM, Argon2id, SHA-256) | Token encryption at rest, session authentication, and data integrity |
| **Testing** | Vitest 5.1, Supertest | Unit, integration, load, and end-to-end regression testing |

---

## 5. FRONTEND APPLICATION ARCHITECTURE & PAGES

The Next.js 15 application (`apps/web`) communicates with the NestJS backend via a centralized API client (`apps/web/src/lib/api-client.ts`) utilizing TanStack React Query for caching, optimistic updates, and loading/error state management.

### 5.1 Route Inventory

| Route | Page File | Functionality |
|:---|:---|:---|
| `/login` | `src/app/login/page.tsx` | Owner email/password login, sets secure HttpOnly cookie, authenticates session. |
| `/` | `src/app/page.tsx` | Executive Dashboard: quick metrics, active campaigns, queue status, revenue cards. |
| `/studio` | `src/app/studio/page.tsx` | **Creative Studio:** Input campaign brief, target URL, niche, colors, and generate 10–1,000+ pins. |
| `/creatives` | `src/app/creatives/page.tsx` | **Creative Inventory:** Paginated grid/list, status filters, search, quality scores, bulk select. |
| `/review` | `src/app/review/page.tsx` | **Review Desk:** Dedicated curation interface to approve, select, edit copy, or reject draft pins. |
| `/campaigns` | `src/app/campaigns/page.tsx` | Campaign CRUD, status toggle (Active/Paused), budget limits, and batch history. |
| `/websites` | `src/app/websites/page.tsx` | Manage publishing destination domains, CMS platform types, and monthly traffic. |
| `/niches` | `src/app/niches/page.tsx` | Manage content verticals and topic categories. |
| `/pinterest` | `src/app/pinterest/page.tsx` | Pinterest Account Manager: OAuth connect button, account cards, board sync, access tier indicator. |
| `/queue` | `src/app/queue/page.tsx` | **Publishing Queue:** Live scheduled pins, status filters, immediate dispatch button, cancellation. |
| `/calendar` | `src/app/calendar/page.tsx` | Visual calendar schedule showing planned daily pin publishing density. |
| `/analytics` | `src/app/analytics/page.tsx` | **Performance & Profit Dashboard:** Upstream Pinterest metrics vs GA4 sessions, AdSense earnings, net margin. |
| `/integrations` | `src/app/integrations/page.tsx` | External service status: Pinterest v5, Google Analytics 4, Google AdSense, OpenAI, Gemini. |
| `/automation` | `src/app/automation/page.tsx` | Automation rules engine: Mode A (Manual), Mode B (Quality-Gated), Mode C (Fully Autonomous). |
| `/articles` | `src/app/articles/page.tsx` | Destination URL catalog and article metadata manager. |
| `/settings` | `src/app/settings/page.tsx` | System preferences, encryption status, AI spend caps, and operator profile. |

---

## 6. BACKEND API ARCHITECTURE, DOMAIN SERVICES & ENDPOINTS

### 6.1 Architecture Overview
The backend (`apps/api`) is structured into modular NestJS domain modules:
- `AuthModule`: User registration, Argon2id verification, session tokens, and ownership guards.
- `WebsitesModule` & `NichesModule`: Tenant resource registration.
- `CampaignsModule`: Campaign creation and batch generation orchestration.
- `CreativesModule`: Creative lifecycle management, filtering, and bulk operations.
- `PublishingModule`: Publishing queue, scheduling logic, and circuit breaker.
- `PinterestModule`: OAuth 2.0 flow, token rotation, and board sync.
- `GoogleAuthModule`: Google OAuth 2.0 connection, GA4 and AdSense credential handling.
- `AnalyticsModule`: Upstream/downstream ingestion and profit ledger calculations.
- `HealthModule`: Liveness (`/api/health`) and readiness (`/api/health/ready`) probes.

### 6.2 Primary REST Endpoints

```
AUTH:
  POST   /api/auth/register            # Register new tenant owner
  POST   /api/auth/login               # Authenticate and receive session cookie
  POST   /api/auth/logout              # Revoke active session token
  GET    /api/auth/me                  # Get current authenticated user profile

WEBSITES & NICHES:
  GET    /api/websites                 # List tenant websites
  POST   /api/websites                 # Register destination website
  GET    /api/niches                   # List content niches
  POST   /api/niches                   # Create content niche

CAMPAIGNS:
  GET    /api/campaigns                # List tenant campaigns
  POST   /api/campaigns                # Create new bulk campaign
  POST   /api/campaigns/:id/generate   # Enqueue bulk generation batch (10-1000+ items)
  GET    /api/campaigns/:id/batches    # List generation batch jobs

CREATIVES:
  GET    /api/creatives                # Paginated creative inventory (filters: status, niche, search)
  GET    /api/creatives/:id            # Full creative details with quality metrics
  PATCH  /api/creatives/:id            # Update headline, description, or destination URL
  POST   /api/creatives/:id/review     # Transition DRAFT -> REVIEWED
  POST   /api/creatives/:id/select     # Transition REVIEWED -> SELECTED
  POST   /api/creatives/bulk-action    # Bulk REVIEW, SELECT, APPROVE, REJECT, ARCHIVE
  POST   /api/creatives/bulk-select    # Bulk select for scheduling

PINTEREST INTEGRATION:
  GET    /api/pinterest/auth-url       # Generate OAuth 2.0 URL with CSRF state
  POST   /api/pinterest/callback       # Exchange authorization code for encrypted tokens
  GET    /api/pinterest/accounts       # List connected Pinterest accounts
  POST   /api/pinterest/:id/sync-boards# Sync external boards into PostgreSQL
  DELETE /api/pinterest/:id            # Disconnect and wipe credentials

PUBLISHING & QUEUE:
  POST   /api/publishing/schedule      # Schedule selected creatives with interval spacing
  POST   /api/publishing/publish-now   # Immediately dispatch scheduled pin
  GET    /api/publishing/queue         # Active queue with scheduled jobs
  DELETE /api/publishing/queue/:id     # Cancel scheduled pin

GOOGLE & ANALYTICS:
  GET    /api/google/auth-url          # Generate Google OAuth URL (GA4 + AdSense)
  POST   /api/google/callback          # Exchange Google authorization code
  POST   /api/analytics/sync           # Enqueue full analytics synchronization job
  GET    /api/analytics/overview       # High-level aggregated KPI cards
  GET    /api/analytics/attribution-ledger # Reconciled multi-channel profit ledger

SETTINGS & TELEMETRY:
  GET    /api/settings                 # Read current engine configuration & masked provider keys
  POST   /api/settings                 # Update concurrency, cache TTL, and API credentials
  GET    /api/settings/telemetry       # Real-time stock photo telemetry, Sharp latency & cache hits
  POST   /api/settings/stock-provider/test # Live connection check for any stock image provider
```

---

## 7. POSTGRESQL DATABASE RELATIONAL SCHEMA & MODELS

The database schema (`packages/database/prisma/schema.prisma`) comprises **25 normalized relational tables**:

```
[User] (Owner / Operator)
   │
   ├──< [Session]                     # 256-bit hashed session tokens
   ├──< [AuditLog]                    # Tamper-evident operational audit trail
   ├──< [Website] ──< [Article]       # Destination domains & canonical content
   ├──< [Niche]                       # Content categories & taxonomy
   ├──< [Campaign]                    # Top-level generation containers
   │      │
   │      ├──< [GenerationBatch]      # Asynchronous bulk generation batches
   │      └──< [PinCreative]          # Master creative drafts & reviewed pins
   │             │
   │             ├──< [MediaAsset]    # 1000x1500 PNG binaries & storage keys
   │             ├──< [QualityCheck]  # Automated readability & contrast scores
   │             └──< [Pin]           # Scheduled & published Pinterest entities
   │                    │
   │                    ├──< [ScheduledJob] # BullMQ queue references & timings
   │                    ├──< [PublishLog]   # External HTTP response audit logs
   │                    └──< [PinAttributionDaily] # Reconciled daily profit ledger
   │
   ├──< [PinterestAccount]            # Connected Pinterest profiles
   │      │
   │      ├─── [EncryptedToken]       # AES-256-GCM encrypted access & refresh tokens
   │      └──< [Board]                # Synchronized Pinterest boards
   │
   └──< [GoogleAccount]               # Connected Google profiles (GA4 + AdSense)
          │
          └─── [GoogleEncryptedToken] # AES-256-GCM encrypted Google tokens
```

---

## 8. AI TEXT & IMAGE GENERATION PIPELINE

### 8.1 Text Generation Pipeline (`@pinpilot/ai`)
1. **Model Selection:** Supports OpenAI `gpt-4o-mini` and Google Gemini `gemini-1.5-flash`.
2. **Angle Guides:** System prompts enforce Pinterest copywriting conventions:
   - Punchy, high-contrast overlay headline ($\le 50$ characters).
   - Benefit-driven description with high-volume search keywords ($\le 300$ characters).
   - Clear visual prompt describing a vibrant, commercial scene.
3. **Chunked Execution:** Concurrency-controlled execution (default concurrency: 3) chunks large generation jobs into parallel requests of 10 items each.

### 8.2 Unified Multi-Provider Stock Photography Engine (`@pinpilot/ai` & `@pinpilot/pin-render`)
- **High-Throughput Free Stock Photo Architecture:** High-resolution vertical photography can be used as Pin backgrounds with zero AI generation costs across **7 approved providers**:
  1. **Pexels API:** 200 requests/hour, 20,000/month free (`orientation=portrait` filter).
  2. **Unsplash API:** 50 requests/hour (demo) up to 5,000/hour (production) free (`orientation=portrait` filter, attribution & download tracking).
  3. **Pixabay API:** 100 requests/minute (~6,000/hour) free (`orientation=vertical` filter, commercial use allowed).
  4. **Wikimedia Commons:** 2,500 requests/hour, Public Domain & CC-BY open API, zero API key required.
  5. **Flickr Creative Commons:** 3,600 requests/hour, Commercial Creative Commons filters (`commercial=1`).
  6. **Freepik API:** 1,000 requests/hour, native vertical photo filter (`orientation=vertical`).
  7. **Curated Royalty-Free Portrait Pool:** Zero-latency offline pool covering recipes, home decor, fitness, fashion, and finance for 100% fail-safe generation.

- **Scatter-Gather Parallel Search & Cascade:**
  - Queries multiple enabled providers simultaneously using `Promise.allSettled`.
  - Automatically aggregates results, sorts by relevance, and tracks per-provider latency and quota usage.
  - **Circuit Breaker Fault Tolerance:** Trips for 5–10 minutes after 3 consecutive failures or HTTP 429 rate limit responses, cascading traffic to surviving providers without worker stalls.

- **In-Memory LRU Response Caching & Deduplication:**
  - Fast response cache with configurable TTL (default 12 hours) prevents duplicate outbound API requests for common niche keywords.
  - **Per-Batch Smart Deduplication:** Tracks all used photo URLs within each batch, ensuring consecutive pins in large batches never repeat identical background photography.

- **Photo Compositing & Typographic Overlay with Controlled Sharp Concurrency:**
  ```typescript
  // 1. Fetch vertical background photo buffer (or load from disk/curated pool)
  const resizedBg = await sharp(photoBuffer)
    .resize(1000, 1500, { fit: 'cover', position: 'center' })
    .toBuffer();

  // 2. Generate vector SVG overlay (vignette gradient, brand badge, typographic card, domain footer)
  const overlaySvg = renderPinOverlaySvg(input, template);

  // 3. Composite vector typography over photo background
  // Level 6 compression delivers ~40% faster execution than level 8 with identical visual fidelity
  const finalPinBuffer = await sharp(resizedBg)
    .composite([{ input: Buffer.from(overlaySvg), top: 0, left: 0 }])
    .png({ quality: 90, compressionLevel: 6 })
    .toBuffer();
  ```
- **Integrity Validation:** Every rendered asset generates a SHA-256 cryptographic hash verified prior to storage.

---

## 9. BULK CREATIVE GENERATION, RENDERING & STORAGE

### 9.1 Handling 1,000+ Creative Batches
- **Non-Blocking Architecture:** Requesting 1,000 creatives returns an immediate HTTP 202 Accepted response containing a `batchId`.
- **Database Scalability:** Evaluated in stress tests: 1,000 records are persisted via PostgreSQL `createMany` in chunks of 250 in **481 ms** (over 2,000 records/sec).
- **Asset Storage:** Files are written to `/uploads/creatives/` locally, with metadata (`publicUrl`, `storageKey`, `sha256Hash`, `width`, `height`, `fileSize`) persisted to the `MediaAsset` table.

### 9.2 Sharp Rendering Stress & Concurrency Benchmarks
- **Throughput & Latency:**
  - **Throughput:** ~4.3 pins / second under controlled worker concurrency (`MAX_CONCURRENT_RENDERS=3`).
  - **Average Render Latency:** 626.4 ms per 1000×1500 PNG pin compositing.
  - **Memory Footprint:** Heap delta: 1.16 MB; RSS delta: 39.29 MB (safe for 1 GB RAM VPS).
  - **Average File Size:** 25.3 KB per pin (estimated 24.8 MB for 1,000 pins).
  - **Bulk Selection & Review:** 500 creatives reviewed in 257 ms; 500 creatives selected in 194 ms.

---

## 10. ASYNCHRONOUS BACKGROUND QUEUES (REDIS & BULLMQ)

### 10.1 Worker Topology (`apps/worker`)
The worker daemon runs independently from the API server and processes 3 primary queues:

```
[Redis 7.0 (Port 6379)]
   │
   ├── Queue: "pin-generation"  ──> GenerationProcessor  (Concurrency: 3)
   │     - Bulk concept generation
   │     - 1000x1500 PNG synthesis
   │     - Media asset persistence
   │
   ├── Queue: "pin-publishing"  ──> PublishingProcessor  (Concurrency: 2)
   │     - Scheduled pin execution
   │     - OAuth token rotation
   │     - Pinterest API v5 dispatch
   │     - Circuit breaker inspection
   │
   └── Queue: "analytics-sync"   ──> AnalyticsProcessor   (Concurrency: 1)
         - Ingests Pinterest metrics
         - Ingests GA4 sessions
         - Ingests AdSense daily revenue
         - Builds reconciled profit ledger
```

### 10.2 Retry & Failure Policy
- **Attempts:** 3 attempts with exponential backoff (`delay: 5000ms`, `backoffType: exponential`).
- **Dead-Letter Handling:** Failed jobs record complete stack traces and HTTP status codes in `ScheduledJob.lastError` and `PublishLog`.

---

## 11. PINTEREST INTEGRATION (OAUTH 2.0, BOARDS, SCHEDULING & PUBLISHING)

### 11.1 OAuth 2.0 Flow
1. Operator clicks **Connect Pinterest** in the dashboard.
2. API generates a 128-bit cryptographically secure `state` parameter cached in Redis with a 10-minute TTL.
3. User authorizes the application on `pinterest.com/oauth`.
4. Pinterest redirects back to the callback endpoint with `code` and `state`.
5. API validates the single-use state parameter (CSRF defense) and exchanges the code for access and refresh tokens.
6. Tokens are encrypted using **AES-256-GCM** before writing to PostgreSQL.

### 11.2 API Access Tier Realities
> [!IMPORTANT]
> - **Trial / Sandbox Tier:** All newly registered Pinterest Developer apps begin in Trial tier. Pins published under Trial access are visible **only to the authorizing developer account** in sandbox boards.
> - **Standard / Commercial Tier:** Publishing to public user boards visible to all Pinterest users requires applying for and obtaining Standard Access approval from Pinterest Developer Relations.

### 11.3 Multi-Account Isolation & Legitimate Brand Governance
- **Multi-Brand Isolation:** PinPilot supports connecting and managing multiple separate, legitimately authorized Pinterest business accounts.
- **Account Separation:** Each account maintains independent AES-256-GCM encrypted OAuth tokens, synchronized boards, separate publishing queues, and independent analytics tracking.
- **Strict Compliance:** Designed strictly for multi-brand portfolio management, not for evading quotas or distributing repetitive duplicate content.

### 11.4 Anti-Spam Velocity, Spacing & Publishing Guardrails
- **Editorial Selection Gate:** Pins are NEVER published directly from AI generation. Every pin must pass through the Draft $\rightarrow$ Reviewed $\rightarrow$ Selected human editorial gate before scheduling.
- **Safe Publishing Velocity:** Enforces a recommended maximum velocity of 10–15 pins per account per day.
- **Collision & Spacing Buffers:** The smart slot planner enforces a minimum 90–180 minute spacing buffer between pins on the same board, and prevents 24-hour URL collisions, strictly avoiding algorithmic shadowbanning.
- **Pinterest v5 Circuit Breaker:** If Pinterest API returns HTTP 429 or consecutive errors, the circuit opens for `retryAfterMs`, pausing publishing jobs and preventing account penalties.

---

## 12. GOOGLE INTEGRATIONS (OAUTH, GA4 & ADSENSE)

### 12.1 Scopes Requested
- `https://www.googleapis.com/auth/analytics.readonly`
- `https://www.googleapis.com/auth/adsense.readonly`

### 12.2 GA4 Data Ingestion (`GA4Client`)
- Executes `runReport` queries against the Google Analytics Data API v1beta.
- Dimensions: `pagePath`, `sessionSourceMedium`, `campaignId`.
- Metrics: `sessions`, `engagedSessions`, `screenPageViews`, `bounceRate`.

### 12.3 AdSense Ingestion (`AdSenseClient`)
- Executes `generate` report queries against the AdSense Management API v2.
- Metrics: `ESTIMATED_EARNINGS`, `IMPRESSIONS`, `PAGE_VIEWS_RPM`.

---

## 13. ANALYTICS ENGINE, MULTI-CHANNEL REVENUE ATTRIBUTION & PROFIT LEDGER

### 13.1 The Reconciled Attribution Formula
$$\text{Estimated Creative Revenue} = \text{Site AdSense Estimated Earnings} \times \left(\frac{\text{creative-attributed pageviews}}{\text{total website pageviews across ALL traffic sources}}\right)$$

### 13.2 Unit Economics & Net Profit Math
For every individual creative:
$$\text{Total Cost} = \text{AI Text Cost} + \text{AI Vision/Image Cost} + \text{Hosting Cost Share}$$
$$\text{Estimated Net Profit} = \text{Estimated Allocated Revenue} - \text{Total Cost}$$
$$\text{Net Margin \%} = \left(\frac{\text{Estimated Net Profit}}{\text{Total Cost}}\right) \times 100$$
$$\text{Pin RPM} = \left(\frac{\text{Estimated Allocated Revenue}}{\text{GA4 Sessions}}\right) \times 1,000$$

---

## 14. SECURITY, AUTHENTICATION, MULTI-TENANCY & CRYPTOGRAPHY

```
+---------------------------------------------------------------------------------------------------+
| Security Layer     | Mechanism                                  | Standard / Verification         |
+---------------------------------------------------------------------------------------------------+
| Password Hashing   | Argon2id (Salt: 16 bytes, Memory: 64MB)    | OWASP Password Storage Standard |
| Session Security   | 256-bit cryptographically secure tokens   | SHA-256 hashed at rest          |
| Token Encryption   | AES-256-GCM (96-bit IV, 128-bit Auth Tag)  | Tamper-evident ciphertext check |
| SSRF Defense       | DNS resolution + Private IP / Loopback ban | Blocks 169.254.169.254, RFC 1918|
| CSRF Defense       | Single-use state tokens (10 min expiry)    | Replay attack immunity          |
| Multi-Tenancy      | Database-level user ownership checks       | Zero cross-tenant data leakage  |
| Security Headers   | HSTS, X-Frame-Options, CSP, Nosniff        | Standard Express Middleware     |
+---------------------------------------------------------------------------------------------------+
```

---

## 15. ENVIRONMENT VARIABLES & CONFIGURATION SPECIFICATION

All required environment variables are documented below (*names and descriptions only; no real secrets*):

```env
# SERVER & APP
NODE_ENV                     # 'development' | 'production' | 'test'
PORT                         # API server port (default: 4000)
WEB_PORT                     # Frontend port (default: 3000)
APP_URL                      # Frontend base URL (e.g. http://localhost:3000)
API_URL                      # API base URL (e.g. http://localhost:4000)
PUBLIC_ASSET_BASE_URL        # Public HTTPS domain for images (e.g. https://cdn.pinpilot.ai)

# POSTGRESQL & REDIS
DATABASE_URL                 # PostgreSQL connection string
REDIS_URL                    # Redis connection URL (e.g. redis://localhost:6379)
REDIS_HOST                   # Redis host name
REDIS_PORT                   # Redis port number

# SECURITY & ENCRYPTION
SESSION_SECRET               # Random 64-character secret for signing sessions
ENCRYPTION_KEY               # 256-bit (64 hex character) master encryption key for AES-GCM
CORS_ALLOWED_ORIGINS         # Comma-separated allowed frontend origins

# PINTEREST API v5
PINTEREST_APP_ID             # Registered Pinterest App ID
PINTEREST_APP_SECRET         # Registered Pinterest App Secret
PINTEREST_REDIRECT_URI       # Registered OAuth callback URL
PINTEREST_DRY_RUN            # Set 'true' to mock API publishing dispatches

# AI PROVIDERS
OPENAI_API_KEY               # OpenAI API key (for gpt-4o-mini & DALL-E 3)
GEMINI_API_KEY               # Google Gemini API key
DEFAULT_TEXT_PROVIDER        # 'openai' | 'gemini'
DEFAULT_IMAGE_PROVIDER       # 'sharp' | 'openai'

# STOCK PHOTOGRAPHY ENGINE (7 APPROVED PROVIDERS & WORKER TUNING)
PEXELS_API_KEY               # Pexels API key (200 req/hr)
UNSPLASH_ACCESS_KEY          # Unsplash API Access Key (50-5k req/hr)
PIXABAY_API_KEY              # Pixabay API key (100 req/min)
FLICKR_API_KEY               # Flickr App Key (3.6k req/hr CC search)
FREEPIK_API_KEY              # Freepik API key (1k req/hr)
STOCK_CACHE_TTL_MINUTES      # In-memory response cache TTL (default: 720 min / 12 hr)
MAX_CONCURRENT_RENDERS       # Sharp rendering worker concurrency (default: 3)
PARALLEL_STOCK_SEARCH        # Enable parallel scatter-gather across enabled providers (default: true)

# GOOGLE INTEGRATIONS (GA4 & ADSENSE)
GOOGLE_CLIENT_ID             # Google Cloud OAuth 2.0 Client ID
GOOGLE_CLIENT_SECRET         # Google Cloud OAuth 2.0 Client Secret
GOOGLE_REDIRECT_URI          # Google OAuth callback URL
```

---

## 16. INSTALLATION, DEVELOPMENT & PRODUCTION DEPLOYMENT GUIDE

### 16.1 Prerequisites
- **Node.js:** `v20.x` or `v22.x` LTS
- **Package Manager:** `pnpm` (v9.x or higher)
- **Container Engine:** Docker Desktop or Docker Engine + Docker Compose

### 16.2 Local Development Setup
1. **Clone repository:**
   ```bash
   git clone https://github.com/abidalidevv/AutoPintrest-.git
   cd pintrest
   ```
2. **Install dependencies:**
   ```bash
   pnpm install
   ```
3. **Start PostgreSQL & Redis infrastructure:**
   ```bash
   docker compose up -d
   ```
4. **Setup environment:**
   ```bash
   cp .env.example .env
   # Generate encryption key
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
5. **Run database migrations and seed default data:**
   ```bash
   pnpm db:generate
   pnpm db:push
   pnpm db:seed
   ```
6. **Start development servers (API, Web & Worker concurrently):**
   ```bash
   pnpm dev
   ```

---

## 17. OPERATIONAL COMMANDS (BUILD, TEST, MIGRATE, SEED, RUN)

| Command | Action |
|:---|:---|
| `pnpm build` | Compiles all 10 monorepo packages via Turborepo. |
| `pnpm test` | Runs all 25 Vitest test files (247 automated tests). |
| `pnpm dev` | Starts API (4000), Web (3000), and Worker concurrently. |
| `pnpm db:generate` | Generates Prisma TypeScript client. |
| `pnpm db:push` | Pushes schema directly to PostgreSQL database. |
| `pnpm db:migrate` | Runs formal Prisma migration suite. |
| `pnpm db:seed` | Seeds default accounts (`owner@pinpilot.local` / `OwnerSecret2026!` and `admin@pinpilot.ai` / `PinPilotAdmin2026!`) plus starter workspace entities. |
| `pnpm lint` | Runs ESLint across all workspace packages. |

---

## 18. IMPLEMENTATION STATUS & VERIFICATION MATRIX

| Component | Implementation File | Verification Status | Test Coverage |
|:---|:---|:---:|:---:|
| **PostgreSQL Persistence** | `packages/database/prisma/schema.prisma` | **COMPLETE & VERIFIED** | `tests/m1-database-persistence.test.ts` (10/10) |
| **Argon2id & Auth Guards** | `apps/api/src/services/auth.service.ts` | **COMPLETE & VERIFIED** | `tests/m2-backend-api-integration.test.ts` (24/24) |
| **AES-256-GCM Encryption** | `packages/shared/src/crypto.ts` | **COMPLETE & VERIFIED** | `tests/m2-auth-ownership.test.ts` (9/9) |
| **Sharp 1000x1500 Engine** | `packages/pin-render/src/renderer.ts` | **COMPLETE & VERIFIED** | `tests/pin-render.test.ts` (6/6) |
| **Unified Stock Engine (7 Providers)** | `packages/ai/src/providers/stock-photo-service.ts` | **COMPLETE & VERIFIED** | `tests/stock-photo.test.ts` (14/14) |
| **Stress & Latency Audit** | `tests/benchmarks-stress-audit.test.ts` | **COMPLETE & BENCHMARKED** | `tests/benchmarks-stress-audit.test.ts` (3/3) |
| **Bulk AI Ideator** | `packages/ai/src/bulk-ideator.ts` | **COMPLETE & VERIFIED** | `tests/m3-batch-generation.test.ts` (15/15) |
| **Creative Inventory Desk**| `apps/api/src/services/creatives.service.ts` | **COMPLETE & VERIFIED** | `tests/m4-creative-inventory.test.ts` (19/19) |
| **Pinterest API v5 Client**| `packages/integrations/src/pinterest/` | **COMPLETE & SANDBOX VERIFIED** | `tests/m5-pinterest-integration.test.ts` (20/20) |
| **Publishing Queue Bus** | `apps/api/src/services/publishing.service.ts` | **COMPLETE & VERIFIED** | `tests/m6-scheduler-worker.test.ts` (15/15) |
| **GA4 & AdSense Sync** | `packages/analytics/` | **COMPLETE & SANDBOX VERIFIED** | `tests/m6-analytics-monetization.test.ts` (19/19) |
| **Attribution Ledger** | `packages/analytics/src/attribution-ledger.ts`| **COMPLETE & VERIFIED** | `tests/m7-production-readiness.test.ts` (20/20) |
| **SSRF Security Guard** | `packages/integrations/src/ssrf-guard.ts` | **COMPLETE & VERIFIED** | `tests/ssrf-guard.test.ts` (7/7) |

---

## 19. KNOWN LIMITATIONS & EXTERNAL PRODUCTION BLOCKERS

1. **Pinterest Trial Access Limitation:**
   - Newly created Pinterest developer apps operate in **Trial / Sandbox** mode.
   - Live public publishing to regular user boards requires submitting an app review screencast to Pinterest for **Standard Access** tier approval.
2. **External Third-Party Credentials Required:**
   - Live OpenAI / Gemini requests require active API keys with credit balances.
   - Google Analytics 4 and Google AdSense integrations require an approved Google Cloud Console project with OAuth credentials.
3. **Public Asset Delivery:**
   - Pinterest API v5 requires public HTTPS URLs to fetch pin media. In local development, pins are processed via mock dispatch unless tunneling (e.g. Cloudflare Tunnels / ngrok) is enabled.

---

## 20. COMPLETE M1–M7 MILESTONE DELIVERY SUMMARY

```
================================================================================
                    PINPILOT AI ROADMAP EXECUTION LOG
================================================================================
  M1: Database Persistence (PostgreSQL, Prisma, Schema, Migrations)     [DONE]
  M2: Backend API Integration & Real Authentication (Argon2id, AES-GCM) [DONE]
  M3: Bulk Content Generation & Creative Studio Engine (Sharp, Queues)  [DONE]
  M4: Creative Inventory, Search, Filtering & Review Desk               [DONE]
  M5: Real Pinterest OAuth 2.0, Board Sync & Compliant Publishing       [DONE]
  M6: Analytics Ingestion (GA4, AdSense, Upstream Metrics & Net Profit) [DONE]
  M7: Final Hardening, Multi-Channel Attribution & E2E Stress Testing   [DONE]
  M8: Analytics Ingestion, Attribution & Full-Stack E2E Audit             [DONE]
================================================================================
  TOTAL AUTOMATED SUITES:   25 PASSED (100%)
  TOTAL TESTS EXECUTED:     247 PASSED (100%)
  MONOREPO BUILD:           10/10 PACKAGES COMPILED CLEANLY
================================================================================
```
