# PinPilot AI — System Architecture & Design Specification

**Version:** 2.0  
**Status:** M0 Architectural Baseline  
**Scope:** Core Platform Topology, Monorepo Boundaries, State Machines & Integration Contracts  

---

## 1. High-Level System Overview

PinPilot AI is an enterprise-grade, self-hosted organic content engine designed to ingest articles from multiple digital properties, synthesize diverse, SEO-optimized Pinterest Pin concepts using multi-model AI, render high-definition image assets via code-driven graphic templates, enforce automated quality & policy gates, and publish through the official **Pinterest API v5** on an intelligent schedule.

Downstream, the platform measures outbound traffic via Google Analytics 4 (Data API) and pairs it with Google AdSense (Management API) reporting to attribute real visitor value and calculate net unit economics per creative, article, and campaign.

```mermaid
flowchart TD
    subgraph ClientLayer ["Client & Interface Layer"]
        Browser["Operator Browser (Desktop/Mobile)"]
        Dashboard["Next.js 15 Web Application<br/>(Tailwind, shadcn/ui, TanStack Query, Recharts)"]
        Browser <--> Dashboard
    end

    subgraph CoreBackend ["Application Backend Layer"]
        APIServer["NestJS API Server<br/>(REST API, Auth, Validation, Orchestration, Swagger)"]
        Dashboard <-->|"HTTP / Session Cookie / JSON"| APIServer
    end

    subgraph DataStorage ["Data & Cache Layer"]
        Postgres[(PostgreSQL 16+<br/>Source of Truth, Relational State)]
        Redis[(Redis 7+<br/>BullMQ Queues, Distributed Locks)]
        Storage[(Cloudflare R2 / S3<br/>Images, Thumbnails, Export Packs)]
        
        APIServer <-->|Prisma ORM| Postgres
        APIServer -->|Enqueue Jobs / Cache| Redis
        APIServer <-->|S3 SDK| Storage
    end

    subgraph AsynchronousWorkers ["Processing & Worker Layer"]
        WorkerProcess["Node.js Background Worker Process<br/>(BullMQ Consumers, Schedulers)"]
        Renderer["Pin Render Engine<br/>(Satori + Sharp SVG/PNG / Playwright fallback)"]
        
        Redis <--> WorkerProcess
        WorkerProcess <-->|Prisma ORM| Postgres
        WorkerProcess --> Renderer
        Renderer --> Storage
    end

    subgraph ExternalEcosystem ["External APIs & Integrations"]
        WP["WordPress REST / RSS / Sitemap"]
        PinterestAPI["Pinterest API v5<br/>(OAuth 2.0, Boards, Pins, Analytics)"]
        AIProviders["AI Providers<br/>(OpenAI & Google Gemini)"]
        GoogleData["Google APIs<br/>(GA4 Data API & AdSense API)"]
        
        WorkerProcess -->|SSRF-Guarded Fetch| WP
        WorkerProcess -->|Encrypted OAuth / Rate-Limited| PinterestAPI
        WorkerProcess -->|Provider Abstraction| AIProviders
        WorkerProcess -->|OAuth Reporting Sync| GoogleData
    end
```

---

## 2. Monorepo Organization & Component Boundaries

The codebase is structured as a high-performance **pnpm workspaces** monorepo managed by **Turborepo**. Clear architectural boundaries prevent circular dependencies and protect credentials.

```
pinpilot-ai/
├── apps/
│   ├── web/                    # Next.js 15 App Router GUI (SSR + Client Components)
│   ├── api/                    # NestJS REST API Gateway & Business Domain Services
│   └── worker/                 # Standalone BullMQ Worker for ingestion, AI, rendering, publishing
├── packages/
│   ├── database/               # Prisma Schema, Migrations, Seeders, Client Export
│   ├── shared/                 # Zod Schemas, Domain Types, Enums, DTOs, Utility Helpers
│   ├── config/                 # Environment Validation, App Constants, Feature Flags
│   ├── ai/                     # Text & Vision Adapters (OpenAI, Gemini), Cost Calculators, Prompt Registry
│   ├── pin-render/             # Graphic Engine (Satori, Sharp, Layouts, 20+ Typographic Templates)
│   ├── integrations/           # Official SDK wrappers (Pinterest v5, Google GA4/AdSense, WP, RSS)
│   └── analytics/              # Attribution Engine, UTM Normalizers, Unit Economics Calculator
├── docs/                       # Specifications, Architecture, ERD, Security, Runbooks
├── infra/                      # Docker Compose configs, deployment manifests
├── docker-compose.yml          # Local Postgres 16 & Redis 7 services
├── pnpm-workspace.yaml
├── turbo.json
└── DEVELOPMENT_STATUS.md
```

### Monorepo Dependency Hierarchy

```mermaid
graph TD
    apps_web["apps/web"] --> packages_shared["packages/shared"]
    apps_web --> packages_config["packages/config"]

    apps_api["apps/api"] --> packages_database["packages/database"]
    apps_api --> packages_shared
    apps_api --> packages_config
    apps_api --> packages_integrations["packages/integrations"]

    apps_worker["apps/worker"] --> packages_database
    apps_worker --> packages_shared
    apps_worker --> packages_config
    apps_worker --> packages_ai["packages/ai"]
    apps_worker --> packages_pin_render["packages/pin-render"]
    apps_worker --> packages_integrations
    apps_worker --> packages_analytics["packages/analytics"]

    packages_pin_render --> packages_shared
    packages_ai --> packages_shared
    packages_integrations --> packages_shared
    packages_analytics --> packages_shared
    packages_database --> packages_config
```

### Strict Architectural Boundary Rules
1. **Frontend Isolation:** `apps/web` never imports or communicates directly with third-party external APIs (Pinterest, OpenAI, Gemini, Google). All interactions flow strictly through `apps/api` via validated HTTP endpoints.
2. **Secret Non-Exposure:** Decryption keys and client secrets reside exclusively in backend and worker runtimes. OAuth access/refresh tokens are **never** returned over the wire to the client.
3. **Queue Invariant:** Redis/BullMQ is treated as an ephemeral scheduling and delivery mechanism. **PostgreSQL is the immutable source of truth.** Every queue job points to a persistent database record; if Redis crashes, the state reconciler reconstructs queue state from PostgreSQL without data loss.

---

## 3. Core Subsystems & Operational Workflows

### 3.1 Website & Article Ingestion Engine
- **Supported Feed Protocols:** WordPress REST API (`/wp-json/wp/v2/posts`), RSS/Atom feeds, XML Sitemaps, and direct manual URL entry.
- **SSRF Hardened Pipeline:** All incoming URLs undergo DNS pre-resolution and IP subnet validation (blocking RFC 1918 private subnets, loopbacks, and cloud link-local metadata endpoints `169.254.169.254`). Maximum 3 redirects followed, re-validating IP addresses on every hop.
- **Deduplication & Change Detection:** Content normalization produces an SHA-256 `content_hash` across canonical URL, title, and body text. Subsequent imports recognize existing articles, logging an `ArticleVersion` only when actual content changes occur.

### 3.2 AI Content Studio (Synthesis Pipeline)
1. **Article Analysis:** Evaluates article text (isolated inside security sandbox delimiters) to extract core intent, audience pain points, primary/secondary keywords, and emotional angles.
2. **Concept Planning:** Generates 3 to 15 completely distinct concepts per article (e.g., Listicles, How-To guides, Checklists, Myth-busting, Actionable Tips) so no two Pins appear or read identically.
3. **Copywriting:** Synthesizes optimized titles (≤100 chars, high-impact keywords near front), descriptions (≤500 chars, conversational, soft CTA, relevant hashtags), and accessible descriptive alt text.
4. **Visual Synthesis & Template Engine:** Matches the concept's mood to high-contrast layouts in `packages/pin-render`. Either marries article photography with typographic card overlays or pairs generated background imagery with readable typography rendered at exact 2:3 Pinterest aspect ratio (1000×1500px).
5. **Cost Accounting:** Tracks provider, model, input/output tokens, and image generation requests per article, logging exact unit costs into the `CostRecord` ledger.

### 3.3 Automated Quality Gate (0–100 Scoring)
Every creative must pass an automated multi-point inspection before it can transition from draft to approved status:

| Evaluation Dimension | Weight | Criteria Checked |
|---|---|---|
| **Destination Relevance** | 25 pts | LLM semantic evaluation comparing Pin copy to destination article text |
| **Content Accuracy & Value** | 20 pts | Verification that claims/promises are substantiated in the article; no clickbait |
| **Visual Quality & Legibility** | 15 pts | Contrast ratio check, text bounds overflow validation, image resolution (1000×1500px) |
| **Copy & SEO Architecture** | 15 pts | Primary keyword positioning, description length, absence of keyword stuffing |
| **Keyword Relevance** | 10 pts | Congruence between board context, niche seed keywords, and creative copy |
| **Originality & Duplicate Guard**| 10 pts | Perceptual image hashing (`phash` Hamming distance) and text Levenshtein comparison |
| **Technical Health** | 5 pts | HTTP 200 response on destination URL, valid UTM format, absence of `noindex` robots tag |

#### Hard-Fail Conditions (Immediate Disqualification)
- Target URL yields 4xx/5xx status or loops indefinitely.
- Perceptual hash matches an existing creative on the same account within a 30-day window (Hamming distance < 5).
- Prohibited policy terms detected (deceptive claims, banned niches, spam patterns).
- Image dimension invalid or missing assets.

---

## 4. Pin Status Lifecycle Finite State Machine

The lifecycle of every creative is governed by a strict, unidirectional state machine ensuring complete operator visibility and auditability:

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> ANALYZING: Import & Trigger AI
    ANALYZING --> GENERATED: Concepts & Copy Complete
    GENERATED --> EVALUATING: Quality Gate Scoring
    
    EVALUATING --> NEEDS_REVIEW: Quality < Threshold or Manual Mode
    EVALUATING --> AUTO_APPROVED: Quality >= Threshold & Mode B/C Enabled
    EVALUATING --> REGENERATE_REQUIRED: Hard Fail / Low Quality (Max 2 Retries)
    
    REGENERATE_REQUIRED --> ANALYZING: Auto-Retry Concept
    REGENERATE_REQUIRED --> NEEDS_REVIEW: Retries Exhausted
    
    NEEDS_REVIEW --> APPROVED: Operator Approved (GUI / Shortcut 'A')
    NEEDS_REVIEW --> REJECTED: Operator Rejected (Shortcut 'R')
    NEEDS_REVIEW --> DRAFT: Operator Edits Copy/Image
    
    AUTO_APPROVED --> SCHEDULED: Auto Slot Assigned
    APPROVED --> SCHEDULED: Scheduled into Calendar Slot
    
    SCHEDULED --> DRY_RUN_READY: If Trial Tier or Dry-Run Mode Active
    DRY_RUN_READY --> EXPORTED: Exported to ZIP/CSV Pack
    
    SCHEDULED --> PROCESSING: Worker Lease Acquired
    
    PROCESSING --> PUBLISHED: Pinterest API v5 Success (201 Created)
    PROCESSING --> RETRY_WAIT: Transient Error (429 / 5xx with Exponential Backoff)
    RETRY_WAIT --> PROCESSING: Retry Due
    
    PROCESSING --> FAILED: Max Retries Exceeded / Fatal Non-Transient
    PROCESSING --> AUTH_REQUIRED: OAuth Token Expired or Revoked (401)
    PROCESSING --> RATE_LIMITED: API Quota Exceeded (Circuit Breaker Paused)
    PROCESSING --> NEEDS_ATTENTION: Timeout / Uncertain API Status
    
    SCHEDULED --> CANCELLED: Operator Cancelled
    PUBLISHED --> [*]
    FAILED --> [*]
    REJECTED --> [*]
```

---

## 5. Publishing Scheduler, Rate Limiting & Circuit Breaker

### 5.1 Smart Slot Planner
- **Target Audience Timing:** Schedules publications during peak engagement windows configured per campaign timezone (e.g., 18:00–22:00 in US Eastern).
- **Anti-Spam Spacing Guard:** Ensures a minimum 24-hour buffer between Pins pointing to the exact same destination URL across the same Pinterest account.
- **Warm-Up Cadence:** Automatically limits newly connected accounts to conservative daily volumes (e.g., Week 1: 3 Pins/day, Week 2: 6 Pins/day, Week 3: 10 Pins/day) before honoring higher owner-defined maximum caps.

### 5.2 Circuit Breaker & Worker Reliability
- **Idempotency Guarantee:** Every publishing job computes a deterministic idempotency key (`hash(account_id + board_id + creative_id + scheduled_date)`).
- **Transient vs Permanent Error Classification:**
  - *Transient (429 Too Many Requests, 502/503/504 Server Error):* Scheduled for retry with exponential jittered backoff, respecting the `Retry-After` header.
  - *Permanent (400 Bad Request, 401 Unauthorized, 403 Forbidden/Account Suspended):* Bypasses retry loop immediately. Account transitions to `AUTH_REQUIRED` or `NEEDS_ATTENTION`, tripping the circuit breaker to prevent account damage.
- **Worker Crash Recovery Protocol:** On worker daemon startup, a reconciliation query inspects all jobs marked `PROCESSING`. If a job's lease timestamp is older than 5 minutes, the worker checks Pinterest for prior existence using the idempotency key before safely requeueing or flagging for human inspection.

---

## 6. Attribution Engine & Unit Economics Architecture

PinPilot AI maintains a transparent, defensible separation between upstream engagement, downstream sessions, and monetary yields:

```
[ Pinterest Pin ]
       │
       ▼ Outbound Click (Tracked by Pinterest API v5)
[ Destination URL with UTM Parameters ]
       │  (?utm_source=pinterest&utm_medium=organic&utm_campaign={slug}&utm_content={creative_id})
       ▼
[ GA4 Engaged Session ] (Captured via Google Analytics Data API)
       │
       ▼ AdSense Account / Site Earnings (Captured via AdSense Management API)
[ Allocated Revenue ]
       │  Formula: (Creative GA4 Sessions / Total Site GA4 Sessions) * Site AdSense Earnings
       ▼
[ Net Creative Profit ]
       Formula: Allocated AdSense Revenue - (AI Text Cost + AI Vision Cost + Storage / Hosting Share)
```

**Data Integrity Standards:**
- Upstream Pinterest "Outbound Clicks" and downstream GA4 "Sessions" are rendered as independent columns and are **never** conflated or assumed equal.
- AdSense earnings at the individual creative level are explicitly branded in the UI and reports with the badge: `ESTIMATED ALLOCATION`. Real unmodeled revenue is displayed exclusively at the verified Site and Account dimensions.
