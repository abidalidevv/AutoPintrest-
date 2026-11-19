# PinPilot AI — Complete Implementation Roadmap (M0–M10)

**Version:** 2.0  
**Status:** M0 Architectural Baseline  
**Governing Rule:** Milestone-by-milestone execution. No milestone advances without explicit owner approval. All integrations tested with honest reporting.

---

## Milestone M0: Planning, Architecture & Specifications (CURRENT)
- **Status:** **COMPLETED**
- **Objective:** Establish the complete architectural foundation, database schema, security threat model, API contracts, and implementation plan without writing feature code.
- **Key Deliverables:**
  - `docs/ARCHITECTURE.md`: High-level topology, monorepo hierarchy, state machines, circuit breaker.
  - `docs/ERD.md`: Mermaid entity-relationship diagram and production-grade Prisma schema.
  - `docs/API_ENDPOINTS.md`: REST API specifications, request/response DTOs, and error standards.
  - `docs/SECURITY.md`: AES-256-GCM token encryption, Argon2id auth, SSRF guard, prompt sandboxing.
  - `docs/RISK_REGISTER.md`: Qualitative risk matrix, mitigations, and operational contingencies.
  - `docs/IMPLEMENTATION_PLAN.md`: Detailed roadmap across all milestones.
  - `DEVELOPMENT_STATUS.md`: Live tracking document.
- **Exit Criteria:** Owner reviews all documents and provides explicit approval (`APPROVED`) to begin M1.

---

## Milestone M1: Foundation, Monorepo & Full Dashboard Shell
- **Objective:** Build the pnpm + Turborepo monorepo, Docker Compose environment, and the complete Next.js 15 dashboard shell with responsive navigation and clearly labeled `DEMO` data.
- **Work Breakdown:**
  1. Initialize `pnpm-workspace.yaml`, `turbo.json`, and monorepo structure (`apps/web`, `apps/api`, `apps/worker`, `packages/*`).
  2. Configure `docker-compose.yml` for PostgreSQL 16 and Redis 7 with persistent local volumes.
  3. Set up `packages/shared` with core TypeScript interfaces, Zod schemas, and enums.
  4. Build `apps/web` with Next.js 15 App Router, Tailwind CSS, shadcn/ui component system, dark/light theme toggle, and collapsible sidebar.
  5. Implement all primary screens with realistic, clearly labeled `DEMO` data:
     - Overview Dashboard (KPI cards, Recharts time-series, quick action pause switches)
     - Websites & Article Library
     - Niches & Campaigns
     - Pinterest Accounts & Boards
     - AI Content Studio & Template Previewer
     - Review Queue (large Pin visual card, quality score breakdown, approve/reject/edit shortcuts)
     - Publishing Calendar & Live Execution Queue
     - Automation Rules Manager
     - Analytics, AdSense Revenue & Net Profit Accounting
     - Integration Health & Settings Panel
  6. Provide working mock authentication and navigation transitions with skeleton loaders and empty states.
- **Verification Commands:**
  - `docker compose up -d`
  - `pnpm install`
  - `pnpm build`
  - `pnpm dev`
- **Acceptance Criteria:** Monorepo builds cleanly; one command starts services; all pages render with responsive design, keyboard shortcuts, and zero broken links.

---

## Milestone M2: Database, Authentication & Core REST API
- **Objective:** Deploy Prisma ORM schema, generate database migrations, implement Argon2id single-owner session authentication, and build robust CRUD endpoints for core entities.
- **Work Breakdown:**
  1. Finalize `packages/database` with PostgreSQL migrations and seed data for default niches and templates.
  2. Implement NestJS backend in `apps/api` with Swagger OpenAPI documentation (`/api/docs`).
  3. Build secure authentication service: Argon2id password hashing, HTTP-only cookie issuance, and session guards.
  4. Implement validated REST CRUD controllers for:
     - `WebsitesService` & `WebsitesController`
     - `NichesService` & `NichesController`
     - `CampaignsService` & `CampaignsController`
     - `ArticlesService` & `ArticlesController`
  5. Enforce tenant ownership boundaries on every query.
  6. Add unit and integration tests for auth, ownership guards, and pagination.
- **Acceptance Criteria:** Database migrations apply cleanly; Swagger UI loads; unit tests pass; unauthorized requests are rejected with 401.

---

## Milestone M3: Website & Article Ingestion Engine
- **Objective:** Build feed parsers and extractors supporting WordPress REST API, RSS/Atom, XML Sitemaps, and direct URL imports with strict SSRF guarding.
- **Work Breakdown:**
  1. Implement `packages/integrations` feed parsers:
     - WordPress REST API client (`/wp-json/wp/v2/posts`)
     - RSS/Atom feed parser (XML feed ingestion)
     - Sitemap XML parser (`post-sitemap.xml`)
  2. Build `SSRFGuard`: DNS pre-resolution, IP subnet blocking (RFC 1918, 127.0.0.1, 169.254.169.254), protocol restriction, and redirect loop protection.
  3. Implement content extraction pipeline: clean body text, headings, excerpt, featured image, categories, author, publish date, word count.
  4. Compute canonical `content_hash` (SHA-256) to detect new vs. updated articles.
  5. Build URL health checker: HTTP 200 verification, `noindex` tag detection, redirect domain consistency.
  6. Build background ingestion job in BullMQ to handle scheduled syncs.
- **Acceptance Criteria:** Successfully imports a real public website; duplicate articles are detected without creating duplicate DB records; SSRF attack payloads are blocked.

---

## Milestone M4: Official Pinterest Integration & Access Tier Architecture
- **Objective:** Implement official Pinterest API v5 OAuth 2.0 PKCE flow, AES-256-GCM token encryption, board sync, Trial/Standard tier display, Dry-Run mode, and Export Pack.
- **Work Breakdown:**
  1. Build official Pinterest OAuth 2.0 Authorization Code flow with state validation.
  2. Implement AES-256-GCM encryption/decryption service for access and refresh tokens.
  3. Build Pinterest API v5 client:
     - Fetch user account and granted scopes
     - Fetch boards list and sync to database
     - Create test sandbox Pin (Trial tier)
  4. Implement Integration Health status page showing access tier (`TRIAL_SANDBOX` vs `STANDARD_APPROVED`), token expiration, and rate-limit headers.
  5. Build **Dry-Run Mode**: Allows complete creative generation and scheduling without external API dispatch.
  6. Build **Export Pack Generator**: Creates a downloadable ZIP containing rendered PNGs and a companion Pinterest bulk-upload CSV.
  7. Build **Standard Access Application Helper**: Checklist, privacy policy template, and screen recording guide for owner's developer submission.
- **Acceptance Criteria:** Real OAuth flow completes; tokens are encrypted at rest; boards sync; export pack generates valid ZIP/CSV; no browser automation is used.

---

## Milestone M5: AI Content Studio, Pin Designer & Quality Gate
- **Objective:** Build provider-agnostic AI text and image adapters (OpenAI + Gemini), synthesis pipeline (analysis -> concepts -> copy), Satori/Sharp rendering engine with 6–8 initial templates, 0–100 quality scoring, and review queue.
- **Work Breakdown:**
  1. Create `packages/ai` provider abstraction: `TextAIProvider`, `ImageAIProvider`, cost tracking, prompt templates in Markdown.
  2. Implement OpenAI and Gemini text adapters; OpenAI image adapter.
  3. Build synthesis workflow:
     - Article Semantic Analysis (topic, intent, audience, keywords)
     - Concept Planner: Generates 3–5 genuinely different angles per article
     - Copywriter: High-impact titles (≤100 chars), natural descriptions (≤500 chars), alt text
  4. Build `packages/pin-render`: Satori + Sharp rendering engine producing 1000×1500px (2:3) high-contrast PNGs across 6–8 initial design templates.
  5. Implement **Automated Quality Gate (0–100)**:
     - Relevance check (LLM judge against destination text)
     - Headline keyword check, length validation
     - Duplicate detection via perceptual image hashing (`phash`) and text similarity
     - Hard-fail enforcement (404 destination, duplicate hash, policy violations)
  6. Build Review Queue GUI: Visual cards, score breakdown, keyboard shortcuts (A/R/E), bulk approve.
- **Acceptance Criteria:** Single article yields 3–5 distinct, readable Pins; quality score reasons are visible; owner can edit, approve, reject, or regenerate.

---

## Milestone M6: Publishing Scheduler & Background Worker
- **Objective:** Build persistent PostgreSQL scheduling, BullMQ worker execution, rate-limit backoff, circuit breaker, crash recovery, and audit logging.
- **Work Breakdown:**
  1. Implement persistent scheduling engine in `apps/worker` using BullMQ and Redis.
  2. Build Smart Slot Planner: Campaign posting windows, timezone handling, 24h spacing buffer between identical URLs, account warm-up cadence.
  3. Worker execution loop:
     - Validates creative status and idempotency key
     - Dispatches Pin creation to Pinterest API v5 (or marks `DRY_RUN_READY` in dry-run mode)
     - Logs attempt, latency, and external Pin ID into `PublishLog`
  4. Error handling & Circuit Breaker:
     - Transient errors (429, 5xx): Exponential jittered retry with `Retry-After` honor
     - Permanent errors (400, 401, 403): Instant circuit trip, notification, no blind retries
  5. Crash Recovery: Startup reconciler inspects orphaned `PROCESSING` jobs older than 5 minutes.
- **Acceptance Criteria:** Worker process survives kill/restart mid-execution without losing or duplicating jobs; idempotency prevents double-publishing.

---

## Milestone M7: Automation Rules Engine & Winner Loop
- **Objective:** Implement campaign automation modes (Mode A: Manual, Mode B: Quality-Gated, Mode C: Full Workflow), declarative rules engine, and performance-based winner detection.
- **Work Breakdown:**
  1. Build campaign automation mode switches (Mode A default, Mode B/C requiring explicit enablement).
  2. Implement declarative Rules Engine: Trigger -> Conditions -> Actions with dry-run evaluation.
  3. Spend Caps: Hard budget limit halts automated generation when reached.
  4. Implement **Winner Detection Loop**:
     - Analyzes outbound CTR and GA4 engaged sessions
     - Identifies winning angles and automatically triggers fresh variations for top-performing articles
     - Flags low-performing angles for operator inspection
  5. Daily in-app digest summarizing published Pins, scheduled jobs, and errors.
- **Acceptance Criteria:** In Mode B, high-scoring Pins auto-schedule while low-scoring Pins route to review; winner loop proposes fresh concepts for high-CTR articles.

---

## Milestone M8: Analytics, Attribution & Net Economics Dashboard
- **Objective:** Connect Google Analytics 4 Data API, Google AdSense Management API, and Pinterest Analytics to provide transparent, labeled unit economics.
- **Work Breakdown:**
  1. Build Google OAuth integration for GA4 and AdSense with read-only scopes.
  2. Implement GA4 Data API client: Sessions, engaged sessions, pageviews filtered to `source=pinterest`.
  3. Implement AdSense Management API client: Account/site earnings, pageviews, and page RPM.
  4. Implement Pinterest Analytics client: Impressions, saves, pin clicks, outbound clicks.
  5. Build Attribution Engine:
     - Strict separation: Pinterest clicks vs. GA4 sessions
     - Revenue allocation: Site earnings apportioned by GA4 session share, strictly labeled `ESTIMATED ALLOCATION`
  6. Build Cost & Profit Dashboard: AI text cost + AI vision cost + hosting share vs. allocated revenue = Net Unit Margin.
- **Acceptance Criteria:** Real authorized reports sync; metrics are never conflated; estimated figures are clearly labeled; profit formulas are mathematically verified.

---

## Milestone M9: Hardening, Security Audit & Deployment Guide
- **Objective:** Execute comprehensive end-to-end test suite, verify security controls, test database backup/restore procedures, and document production runbooks.
- **Work Breakdown:**
  1. Complete test suite: Unit tests, integration tests with mocked HTTP clients, and Playwright E2E tests for the web dashboard.
  2. Security audit: Verify AES-256-GCM token encryption, SSRF protection, Argon2id auth, rate limiting, and dependency vulnerability scan.
  3. Database backup & restore script: Automated nightly PostgreSQL dumps with test restore verification.
  4. Create deployment documentation: Docker Compose production deployment, VPS/Railway setup guide, environment variable checklist.
  5. Author Operator Runbook and Owner User Guide.
- **Acceptance Criteria:** All automated tests pass; zero security vulnerabilities; backup/restore procedure verified; runbooks complete.

---

## Milestone M10: Facebook Page Module (Phase 2)
- **Objective:** Extend the platform to publish to authorized Facebook Pages using the official Meta Graph API.
- **Work Breakdown:**
  1. Meta OAuth 2.0 flow for authorized Facebook Pages (`pages_manage_posts`, `pages_read_engagement`).
  2. AI copywriter for Facebook link posts and video captions.
  3. Scheduled Page publishing and video Reels upload flow where approved.
  4. Meta App Review documentation checklist and dry-run mode.
  5. Facebook analytics sync and unified cross-platform reporting.
- **Acceptance Criteria:** Authorized Page posts publish on schedule; Reels upload flow operates according to current Graph API rules; dry-run mode functional.
