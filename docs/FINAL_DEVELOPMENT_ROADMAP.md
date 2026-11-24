# PINPILOT AI — FINAL MASTER SPECIFICATION & DEVELOPMENT ROADMAP (V3.0)
## Bulk AI Pin Generation, Inventory Curation & Pinterest Automation Platform

**Specification Version:** 3.0 (Final Product Vision)  
**Date:** November 23, 2026  
**Governing Principle:** Formal Roadmap & Architectural Baseline. Zero code changes performed during this review. Awaiting explicit user approval before implementation.

---

## 1. Executive Summary & Core Business Direction

PinPilot AI is an enterprise-grade AI content generation, visual design synthesis, bulk inventory curation, scheduling, and monetization analytics platform for Pinterest.

### Primary Business Objective
To generate large volumes of high-quality, original Pinterest Pin creatives across multiple niches, topics, and campaigns, driving authentic organic Pinterest visitors to the user's destination websites, and monetizing eligible traffic through Google AdSense.

### Core Product Philosophy
- **Destination-Link Workflow:** The user supplies destination website URLs as target links for generated Pins. PinPilot **never** crawls, scrapes, scans, imports articles, or requires WordPress/CMS credentials.
- **Asynchronous Bulk Generation:** Generating large batches (20 to 500+ concepts) runs exclusively through resilient background workers (BullMQ + Redis), never blocking HTTP requests.
- **Human-in-the-Loop Curation:** In full accordance with Pinterest Developer Guidelines, Pins are **never** published autonomously from drafts. Users explicitly review, curate, and select Pins via a high-speed bulk selection desk before they enter the scheduling queue.
- **Strict Compliance:** Zero account farms, zero proxy rotators, zero fingerprint spoofing, zero CAPTCHA bypass, and zero artificial engagement.
- **Full-Funnel Unit Economics:** Real-time financial attribution pairing Pinterest traffic with Google Analytics 4 (GA4) sessions, Google AdSense revenue, and AI token/image production costs.

```mermaid
flowchart TD
    subgraph Input ["1. User Campaign Brief (30 Seconds)"]
        Dest["Destination Website URL"]
        Niche["Niche & Target Audience"]
        Brief["Topic / Campaign Brief"]
        Keywords["Optional Target Keywords"]
        Brand["Brand Colors & Logo"]
        Count["Batch Count (20 - 500+)"]
    end

    subgraph QueueLayer ["2. Asynchronous Queue & Workers"]
        API["NestJS API (POST /campaigns/:id/generate)"]
        Redis[(Redis 7+ Queue)]
        Worker["BullMQ Worker Process<br/>(Concurrency, Rate-Limits, Retries)"]
    end

    subgraph Engines ["3. Synthesis & Design Engines"]
        AIEngine["AI Content Engine<br/>(OpenAI / Gemini Adapters)"]
        Angles["Angle Generator<br/>(How-To, Listicle, Problem/Solution, Inspiring)"]
        Renderer["2:3 Graphic Pin Studio<br/>(1000x1500 Satori/Sharp Templates)"]
        ImageGen["Pluggable Image Provider<br/>(AI Imagery / Compositions)"]
        QualityGate["Quality & pHash Duplicate Gate"]
    end

    subgraph Inventory ["4. Bulk Creative Inventory (State Machine)"]
        Drafts["DRAFT Inventory<br/>(Batch Tagged & Scored)"]
        ReviewDesk["Bulk Selection Desk<br/>(User Selects Specific Pins)"]
        Selected["SELECTED FOR PUBLISHING"]
    end

    subgraph Dispatch ["5. Pinterest Scheduling & Publication"]
        Calendar["Smart Slot Planner<br/>(Anti-Collision Spacing)"]
        PinterestAPI["Official Pinterest API v5<br/>(Multi-Account & Boards)"]
        Published["PUBLISHED PIN"]
    end

    subgraph Analytics ["6. Attribution & Unit Economics"]
        PinMetrics["Pinterest Telemetry<br/>(Impressions, Saves, Outbound Clicks)"]
        GA4["GA4 Sessions & AdSense Revenue"]
        Ledger["AI Generation Cost Ledger"]
        NetProfit["Net Unit Economics ($/Pin)"]
    end

    Input --> API --> Redis --> Worker
    Worker --> AIEngine --> Angles --> Renderer --> ImageGen --> QualityGate --> Drafts
    Drafts --> ReviewDesk -->|User Explicit Selection| Selected
    Selected --> Calendar --> PinterestAPI --> Published
    Published --> PinMetrics --> Analytics
    GA4 --> Analytics
    Ledger --> Analytics
    Analytics --> NetProfit
```

---

## 2. Core Functional Requirements

### 2.1 The Simple User Workflow
The user journey is straightforward and takes under 30 seconds:
1. **Destination Website:** Add/select destination URL (e.g., `https://mybakingbrand.com/sourdough-scoring-guide`). *No website connection or crawling required.*
2. **Niche Selection:** Choose or enter a niche (e.g., `Artisan Baking & Fermentation`).
3. **Topic / Campaign Brief:** Enter a topic or brief (e.g., `5 Common Sourdough Scoring Mistakes and How to Fix Them`).
4. **Optional Brand Styling:** Provide target keywords, target country, brand logo, brand colors, and visual tone.
5. **Creative Count:** Select target draft batch size (e.g., 20, 50, 100, 250, 500).
6. **Click "Generate":** The API enqueues the job and returns immediately with a `batchId`.

### 2.2 AI Content Generation Engine
- **Original Content Synthesis:** Generates content independently of existing website copy.
- **Editorial Angles:** Diversifies concepts across 5 primary angles:
  1. *How-To / Educational:* Step-by-step masterclasses and tips.
  2. *Listicle / Curated:* Numbered tips, tools, mistakes to avoid.
  3. *Problem / Solution:* Troubleshooting specific user obstacles.
  4. *Inspirational / Lifestyle:* Aesthetic visual motivation.
  5. *Commercial / Intent:* Buyer guides and product roundups.
- **SEO & Copywriting Rules:**
  - Attention-grabbing, honest headlines (no exaggerated claims or false virality promises).
  - High-converting Pinterest titles (under 100 characters).
  - Search-optimized descriptions (250–500 characters) with natural keywords and clear calls to action.
  - Search hashtags and metadata.
- **Pluggable AI Adapters:** Clean provider abstraction supporting OpenAI (GPT-4o / GPT-4o-mini) and Google Gemini (Gemini 2.5 Flash / Pro).

### 2.3 AI Pin Design Studio
- **Standard Dimensions:** Exactly 1000 × 1500 pixels (standard vertical 2:3 aspect ratio).
- **Multiple Professional Templates:**
  - *Minimalist Bold Headline:* High-impact typography for clear reading on mobile.
  - *Editorial Split Card:* Image on top/bottom with colored text card overlay.
  - *Multi-Step Checklist Frame:* Visual hierarchy for numbered tips.
  - *High-Contrast Pill Card:* Floating card with rounded badges.
  - *Framed Recipe / Instruction Card:* Clean border with footer branding.
- **Image Generation & Composition:** Pluggable image adapters producing clean visual backgrounds, textures, or illustrative assets.
- **Automated Quality Checks:** Text contrast ratio verification, safe-zone margin validation (avoiding Pinterest UI buttons), and perceptual hash (pHash) duplicate detection.

### 2.4 Bulk Creative Inventory & State Machine
Every generated creative moves through a strict, transparent state machine:
$$\mathbf{DRAFT} \longrightarrow \mathbf{REVIEWED} \longrightarrow \mathbf{SELECTED} \longrightarrow \mathbf{SCHEDULED} \longrightarrow \mathbf{PUBLISHED}$$
*(Auxiliary states: `REJECTED`, `FAILED`, `ARCHIVED`).*

- **Bulk Selection Interface:**
  - Grid preview and tabular list with batch selection checkboxes.
  - Smart selection triggers: "Select All Above Score 85", "Select Angle: How-To", "Bulk Assign to Board X".
  - One-click regeneration of rejected concepts.
  - Real-time job progress tracking and failure diagnostics.

### 2.5 Pinterest Account Management & Compliant Scheduling
- **Official Pinterest API v5:** Uses authorized business accounts with OAuth 2.0.
- **Multi-Account Support:** Organizes multiple Pinterest business accounts, keeping credentials, boards, publishing histories, and rate limits isolated.
- **Human Review Mandate:** Only Pins explicitly marked as `SELECTED` by the operator are eligible for scheduling. Zero automated publishing of raw unreviewed drafts.
- **Smart Scheduling Calendar:** Anti-collision buffer enforcing at least 24 hours between Pins linking to the exact same destination URL on the same board.
- **Publishing Queue:** Idempotent dispatching, exponential backoff retries, and master emergency pause/resume controls.

### 2.6 AdSense Traffic Analytics & Net Profit Accounting
- **Pinterest Metrics:** Impressions, saves, outbound clicks, and click-through rate (CTR).
- **Traffic Validation:** Outbound visits measured via GA4 Data API; verified AdSense revenue via AdSense Management API.
- **Full Unit Economics Ledger:**
  $$\text{Net Profit} = (\text{AdSense Revenue} + \text{Attributed Value}) - (\text{AI Token Costs} + \text{AI Image Costs} + \text{Infra Costs})$$

---

## 3. Architectural Impact & Codebase Preservation

### 3.1 Preserved Assets (From M1 & M2)
The existing implementation is heavily utilized:
- **Database & Prisma:** PostgreSQL 16 schema, existing migrations, Argon2id auth, audit logging, and seed mechanisms.
- **Auth & Ownership Isolation:** JWT/session cookies, `@CurrentUser()` decorator, and multi-tenant security guards.
- **Niches Domain:** Reused directly (`name`, `description`, `audienceProfile`, `brandVoice`, `visualStyle`, `keywordSeeds`).
- **Pinterest Integration Foundation:** Encrypted token storage (`EncryptedToken`), board mappings, rate limiter, and circuit breaker.
- **Publishing & Queue Foundation:** `PublishingQueue`, `ScheduleSlot`, and calendar slot models.
- **Quality Gate & Rendering:** 1000 × 1500 SVG Satori/Sharp rendering engine (`packages/pin-render`) and pHash duplicate detector (`packages/ai`).

### 3.2 Required Schema & Architecture Adaptations
1. **Decouple `PinCreative` from Articles:**
   - In `schema.prisma`, make `articleId String?` optional. Pins link directly to `campaignId` and carry their own `destinationUrl`.
2. **Add Campaign Brief Fields:**
   - Extend `Campaign` with: `topicBrief String?`, `targetKeywords String[]`, `destinationUrl String?`, `brandColors String[]`, `brandLogoUrl String?`, `visualStyle String?`.
3. **Add `GenerationBatch` Model:**
   - Tracks bulk runs: `id`, `campaignId`, `status` (`QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`), `requestedCount`, `generatedCount`, `tokenCostUsd`, `errorDetails`.
4. **Refocus `Website` Model:**
   - Treated strictly as **Destination Link Profile** (holding domain presets, brand logo, default colors, and UTM settings; zero crawling/scraping logic).
5. **Implement Real Background Worker Queue (BullMQ + Redis):**
   - Connect `apps/worker` to `pinpilot-redis` (port 6379) via BullMQ.
   - Enqueue jobs from NestJS `CampaignsController` without blocking HTTP connections.

---

## 4. Master Development Roadmap (M1–M7)

### Completed Milestones
- **M1: PostgreSQL Database Persistence & Seed:** **COMPLETE & VERIFIED**
  - PostgreSQL 16 Docker Compose, initial Prisma migration, Argon2id admin seed, 10 integration tests passing.
- **M2: Backend API Integration & Real Authentication:** **COMPLETE & VERIFIED**
  - NestJS 11 domain services, ownership isolation, HttpOnly session cookies, CSRF mitigation, 24 integration tests passing.

---

### Upcoming Milestones

```mermaid
flowchart LR
    M3["Milestone M3<br/>Asynchronous Bulk AI Engine<br/>& Worker Queue"] --> M4["Milestone M4<br/>Bulk Creative Inventory<br/>& Curation Desk"]
    M4 --> M5["Milestone M5<br/>Pinterest Multi-Account<br/>& Compliant Scheduling"]
    M5 --> M6["Milestone M6<br/>AdSense Monetization<br/>& Traffic Analytics"]
    M6 --> M7["Milestone M7<br/>High-Volume Stress Testing<br/>& Production Release"]
```

---

### Milestone M3: Asynchronous Bulk AI Content Generation & Creative Engine
- **Primary Objective:** Build the background queue and AI generation pipeline that transforms a simple campaign brief into dozens/hundreds of original 1000 × 1500 px Pinterest creative drafts asynchronously.
- **Key Deliverables:**
  1. *Schema Migration:* Make `PinCreative.articleId` optional; add campaign brief fields and `GenerationBatch` model.
  2. *Redis & BullMQ Setup:* Configure BullMQ queues (`generation-queue`) in `apps/api` and `apps/worker` connecting to persistent Redis.
  3. *AI Content Engine:* Pluggable OpenAI and Gemini adapters generating diverse editorial angles, SEO titles, descriptions, keywords, hooks, and CTAs.
  4. *Pin Design Studio Engine:* 1000 × 1500 px 2:3 aspect ratio renderer producing high-definition visual assets with brand colors, typography overlays, and quality scoring.
  5. *API Contracts:* `POST /campaigns/:id/generate` (asynchronous enqueue), `GET /campaigns/:id/batches/:batchId` (status & live progress).
  6. *Automated Integration Tests:* Verify background worker job processing, retry handling, cost tracking, and creative persistence.
- **Exit Criteria:** Enqueueing a batch of 50 Pins returns immediately; background worker generates 50 distinct creatives in PostgreSQL with quality scores and image assets under 60 seconds; all automated tests pass.

---

### Milestone M4: Bulk Creative Inventory, Search & Curation Desk
- **Primary Objective:** Build the high-throughput creative management system allowing the operator to inspect, filter, approve, reject, and explicitly select Pins for publishing.
- **Key Deliverables:**
  1. *Creative Inventory UI (`apps/web`):* Grid and tabular views with full-size 1000 × 1500 image preview modal, template indicators, and quality score breakdowns.
  2. *Search & Filter Engine:* Instant filtering by campaign, generation batch, editorial angle, quality score, status, and creation date.
  3. *Bulk Selection Desk:* Multi-select actions ("Select Top N by Score", "Bulk Select Angle", "Select All").
  4. *State Transitions:* Move creatives from `DRAFT` $\rightarrow$ `REVIEWED` $\rightarrow$ `SELECTED`.
  5. *Regeneration Action:* One-click prompt adjustment to regenerate rejected creatives.
  6. *Automated Integration Tests:* Test bulk selection endpoints, state consistency, and permission validation.
- **Exit Criteria:** User can filter 500 draft creatives, bulk-select 50 top-scoring Pins with two clicks, and review individual copy/design seamlessly; full monorepo build passes.

---

### Milestone M5: Pinterest Multi-Account Management & Compliant Publishing
- **Primary Objective:** Connect multiple authorized Pinterest business accounts and implement the official scheduling and publishing pipeline for user-selected Pins.
- **Key Deliverables:**
  1. *Pinterest OAuth 2.0 Multi-Account:* Authorized connection for multiple business profiles with encrypted token storage (`AES-256-GCM`).
  2. *Board Management:* Live board synchronization, category mapping, and default board assignments.
  3. *Smart Slot Planner:* Intelligent calendar scheduler enforcing a 24-hour spacing buffer per destination URL per board.
  4. *Idempotent Dispatch Worker:* BullMQ publishing worker executing scheduled dispatches through the official Pinterest API v5 with rate-limit pacing and circuit breaker protection.
  5. *Publishing Calendar & Logs:* Visual calendar UI, upcoming dispatch queue, retry logging, and master emergency pause switch.
  6. *Zero-Tolerance Policy Verification:* Enforce user selection mandate; zero autonomous publishing of unreviewed drafts.
- **Exit Criteria:** User schedules selected Pins to multiple accounts; dispatcher publishes pins at scheduled slots using official API contracts; rate limits and error states handled gracefully; automated tests pass.

---

### Milestone M6: AdSense Monetization, Traffic Attribution & Unit Economics
- **Primary Objective:** Build the complete financial analytics and attribution engine connecting Pinterest organic traffic with GA4 sessions, Google AdSense revenue, and AI production costs.
- **Key Deliverables:**
  1. *Pinterest Performance Telemetry:* Automated daily ingestion of impressions, saves, outbound clicks, and CTR per Pin, board, and account.
  2. *GA4 Session Attribution:* Outbound click reconciliation with landing page sessions and bounce rates.
  3. *Google AdSense Revenue Ledger:* Daily revenue sync tracking estimated and actual earnings per destination domain.
  4. *Cost Accounting Engine:* Token cost aggregation, image generation cost tracking, and infrastructure amortization.
  5. *Net Profit Dashboard:* Visual analytics charts (Recharts) displaying net profitability ($/Pin, $/Campaign) and traffic quality indicators.
  6. *Automated Unit Economics Tests:* Validate ledger calculations, metric segregation, and reconciliation math under stress.
- **Exit Criteria:** Dashboard displays accurate net profit margins taking into account actual AdSense earnings minus AI token/image costs; 100% test pass rate.

---

### Milestone M7: High-Volume Stress Testing, Hardening & Production Release
- **Primary Objective:** Validate the entire platform under extreme concurrency and heavy batch loads, conduct security audits, and prepare the production release.
- **Key Deliverables:**
  1. *Heavy Load Stress Suite:* Simulate 1,000+ Pin batch generation runs, concurrent queue processing, and cryptographic token operations under load.
  2. *Security & Isolation Audit:* OWASP Top 10 compliance, SSRF protection, strict tenant data isolation, and encrypted secret management.
  3. *Offline Export Package Generator:* One-click ZIP export containing full-resolution 1000 × 1500 PNG assets, CSV metadata sheets, and posting schedules.
  4. *Production Runbook & Documentation:* Deployment guide, Docker compose configuration, backup procedures, and operational runbook.
  5. *Final Verification Report:* Monorepo build and complete test suite pass.
- **Exit Criteria:** System survives a 1,000-Pin batch generation without memory leaks or dropped jobs; all tests pass; documentation complete; final approval.

---

## 5. Recommended Next Action

The logical, dependency-sound next step is **Milestone M3: Asynchronous Bulk AI Content Generation & Creative Engine**.

### Immediate M3 Scope:
1. Update Prisma schema (make `PinCreative.articleId` optional; add campaign brief fields and `GenerationBatch` model).
2. Wire BullMQ and Redis in `apps/worker` for asynchronous batch jobs.
3. Implement pluggable AI text & image adapters in `packages/ai`.
4. Connect the 1000 × 1500 px 2:3 renderer in `packages/pin-render` to the background generation worker.
5. Provide API endpoints for `POST /campaigns/:id/generate` (enqueue) and `GET /campaigns/:id/batches/:batchId` (status).
6. Build automated integration test suite proving end-to-end background batch generation.

---

## 6. Awaiting Explicit Approval

Per your strict instructions:
- **No application code has been modified during this turn.**
- The revised master specification, architectural dependencies, and milestone roadmap are formally documented.

**Status:** Ready to proceed. Please review this roadmap and provide your approval to begin **Milestone M3: Asynchronous Bulk AI Content Generation & Creative Engine**.
