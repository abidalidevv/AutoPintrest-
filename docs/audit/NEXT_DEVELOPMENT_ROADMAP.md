# PINPILOT AI — NEXT DEVELOPMENT ROADMAP

**Audit Date:** November 20, 2026  
**Auditor:** Senior Full-Stack Architect & Production Engineering Lead  
**Repository:** `PinPilot AI`  
**Current Readiness Score:** 4.8 / 10 (Prototype / Simulated Persistence)  
**Target Readiness Score:** 10 / 10 (Production-Ready Commercial SaaS)

---

## 1. Roadmap Overview & Strategic Phasing

The PinPilot AI codebase contains high-quality domain packages with 83 passing automated tests. However, the four runtime tiers (Web, API, Worker, Database) are disconnected from one another.

This roadmap outlines a strict, sequential engineering plan to turn PinPilot AI into a fully functional, self-hosted or cloud-deployed Pinterest automation platform.

```mermaid
flowchart LR
    M1["Milestone 1<br/>Database Persistence"] --> M2["Milestone 2<br/>API Controller Wiring"]
    M2 --> M3["Milestone 3<br/>Frontend API Integration"]
    M3 --> M4["Milestone 4<br/>BullMQ Redis Worker"]
    M4 --> M5["Milestone 5<br/>Pinterest OAuth & Publish"]
    M5 --> M6["Milestone 6<br/>Google OAuth & Analytics"]
    M6 --> M7["Milestone 7<br/>Production Hardening"]
```

---

## 2. Milestone by Milestone Engineering Plan

### Milestone 1: Database Migration & Real Persistence (P0)

- **Priority:** P0 (Highest - Blocker for all downstream tiers)
- **Problem:**
  `packages/database/prisma/schema.prisma` defines 30+ relational models, but zero migrations exist. No live database connection is utilized by the backend API.
- **Required Changes:**
  1. Boot live PostgreSQL container via `docker-compose.yml`.
  2. Generate initial schema migration: `pnpm --filter @pinpilot/database prisma migrate dev --name init`.
  3. Create database seed script (`packages/database/prisma/seed.ts`) creating default tenant, admin user with Argon2id hashed password, sample website, and default canvas templates.
  4. Implement `PrismaService` connection health checks in `apps/api/src/common/prisma.service.ts`.
- **Relevant Files:**
  - `packages/database/prisma/schema.prisma`
  - `packages/database/prisma/seed.ts` (New)
  - `packages/database/src/client.ts`
  - `apps/api/src/common/prisma.service.ts`
  - `docker-compose.yml`
- **Acceptance Criteria:**
  - `prisma/migrations/` contains committed SQL migration scripts.
  - PostgreSQL container runs and successfully executes migrations on startup.
  - `pnpm db:seed` inserts initial seed records without error.
  - Data remains intact across container restart.
- **Dependencies:** Docker or local PostgreSQL instance.

---

### Milestone 2: API Controller Wiring & Real Authentication (P0)

- **Priority:** P0
- **Problem:**
  NestJS controllers currently mutate ephemeral in-memory class arrays (`private websites = [...DEMO_WEBSITES]`). The auth controller returns a static cookie `demo_session_token_12345` without verifying passwords.
- **Required Changes:**
  1. Inject existing domain services (`WebsitesService`, `CampaignsService`, `NichesService`, `AuthService`, `AuditService`) into NestJS controllers.
  2. Wire domain services to `PrismaService` instead of mock stores.
  3. Replace `AuthController` with real Argon2id verification (`@pinpilot/security.verifyPassword()`).
  4. Issue signed JWTs or store cryptographically secure session tokens in Redis/PostgreSQL with expiration timestamps.
  5. Enforce tenant isolation in all queries using authenticated `req.user.tenantId`.
- **Relevant Files:**
  - `apps/api/src/controllers/auth.controller.ts`
  - `apps/api/src/controllers/websites.controller.ts`
  - `apps/api/src/controllers/articles.controller.ts`
  - `apps/api/src/controllers/campaigns.controller.ts`
  - `apps/api/src/controllers/niches.controller.ts`
  - `apps/api/src/controllers/creatives.controller.ts`
  - `apps/api/src/controllers/pins.controller.ts`
  - `apps/api/src/services/*.service.ts`
  - `apps/api/src/guards/auth.guard.ts`
- **Acceptance Criteria:**
  - POST `/api/v1/auth/login` verifies user against database and rejects invalid passwords.
  - POST `/api/v1/websites` creates a persistent record in PostgreSQL table `Website`.
  - Restarting the API process preserves all created websites, campaigns, and pins.
  - 100% of ephemeral `private * = [...DEMO_*]` arrays removed from controllers.
- **Dependencies:** Milestone 1.

---

### Milestone 3: Frontend Full-Stack Integration (P0)

- **Priority:** P0
- **Problem:**
  All 16 Next.js pages currently import `DEMO_*` constants, use component-scoped `useState`, and simulate actions with `setTimeout(..., 1200)` and browser `alert()` popups.
- **Required Changes:**
  1. Implement centralized API client (`apps/web/src/lib/api-client.ts`) with request interceptors, bearer auth, and error toasts.
  2. Setup `@tanstack/react-query` provider in `apps/web/src/app/providers.tsx`.
  3. Create query/mutation hooks for all entities:
     - `useWebsites()`, `useCreateWebsite()`, `useSyncWebsite()`
     - `useArticles()`, `useExtractArticle()`
     - `useCampaigns()`, `useCreateCampaign()`
     - `useGeneratePins()`, `useApprovePin()`, `useRejectPin()`
     - `useAnalytics()`
  4. Replace `alert()` dialogs with modern toast notifications (`sonner` or `react-hot-toast`).
  5. Refactor `/login` to submit credentials to `/api/v1/auth/login` and store auth state securely.
- **Relevant Files:**
  - `apps/web/src/lib/api-client.ts` (New)
  - `apps/web/src/hooks/use-*.ts` (New)
  - `apps/web/src/app/providers.tsx`
  - `apps/web/src/app/(dashboard)/*` (All 16 routes)
- **Acceptance Criteria:**
  - Adding a website in the UI persists to PostgreSQL via the API.
  - Refreshing the browser displays the persisted website from the database.
  - Action buttons show real pending/loading states during network calls and toast on success/error.
  - Zero hardcoded `DEMO_*` constants imported in production dashboard pages.
- **Dependencies:** Milestone 2.

---

### Milestone 4: BullMQ & Redis Background Worker Daemon (P0)

- **Priority:** P0
- **Problem:**
  `apps/worker` currently runs an in-memory interval loop polling an in-memory RAM array. Publishing jobs are lost on restart.
- **Required Changes:**
  1. Connect BullMQ `Queue` and `Worker` to Redis container (`redis://localhost:6379`).
  2. Define persistent job processors:
     - `website-sync`: Periodically pulls RSS/Sitemap/WordPress articles.
     - `ai-generation`: Executes batch creative concept generation.
     - `pin-publishing`: Dispatches approved pins to Pinterest at their scheduled timestamp.
  3. Implement exponential backoff, rate limit handling, and failed job dead-letter queue.
  4. Hook Pin approval in Review Queue (`POST /api/v1/pins/:id/approve`) to enqueue delayed BullMQ publish jobs based on the slot schedule.
- **Relevant Files:**
  - `apps/worker/src/index.ts`
  - `apps/worker/src/processors/publish.processor.ts` (New)
  - `apps/worker/src/processors/sync.processor.ts` (New)
  - `apps/worker/src/worker.engine.ts`
  - `apps/api/src/services/queue.service.ts` (New)
- **Acceptance Criteria:**
  - Scheduled pins are stored in Redis BullMQ queues.
  - Killing and restarting `apps/worker` does not lose queued publish jobs.
  - Scheduled jobs fire precisely at their designated timestamp.
  - Worker updates `Pin` status in PostgreSQL from `SCHEDULED` to `PUBLISHED` or `FAILED`.
- **Dependencies:** Milestone 1, Milestone 2.

---

### Milestone 5: Pinterest OAuth 2.0 PKCE & Publishing Pipeline (P0)

- **Priority:** P0
- **Problem:**
  `PinterestClient` has pin creation methods, but no OAuth callback, token exchange, or token refresh endpoints exist. No raster PNG generation exists (SVG text cannot be pinned directly).
- **Required Changes:**
  1. Implement Pinterest OAuth 2.0 PKCE initiation route:
     - `GET /api/v1/integrations/pinterest/connect` -> redirects to `https://www.pinterest.com/oauth/` with state parameter.
  2. Implement OAuth callback handler:
     - `GET /api/v1/integrations/pinterest/callback` -> exchanges authorization code for access & refresh tokens.
  3. Encrypt tokens using `@pinpilot/security` AES-256-GCM and store in `SocialAccount` table.
  4. Implement Board Synchronization endpoint:
     - `GET /api/v1/integrations/pinterest/boards` -> pulls user's boards via `GET /v5/boards`.
  5. Implement raster image rendering pipeline in Worker:
     - Rasterize template SVG to 1000x1500 PNG using `sharp` or `@resvg/resvg-js`.
     - Upload image binary to local storage or Cloud storage (S3/R2/GCS).
     - Provide public HTTPS image URL to Pinterest `createPin` payload.
  6. Add token refresh middleware before token expiration (Pinterest tokens expire after 30 days).
- **Relevant Files:**
  - `apps/api/src/controllers/integrations.controller.ts`
  - `apps/api/src/services/pinterest.service.ts` (New)
  - `packages/integrations/src/pinterest/`
  - `packages/canvas/src/rasterizer.ts` (New)
  - `apps/worker/src/processors/publish.processor.ts`
- **Acceptance Criteria:**
  - User can click "Connect Pinterest" in UI, authorize app on Pinterest, and redirect back with connected account status.
  - Boards dropdown populates with user's real Pinterest boards.
  - Scheduled Pin renders to 1000x1500 PNG and publishes to real Pinterest board.
  - Pin URL appears in Review Queue as `https://pinterest.com/pin/<pin_id>`.
- **Dependencies:** Milestone 2, Milestone 3, Milestone 4.

---

### Milestone 6: Google OAuth & Analytics Integration (P1)

- **Priority:** P1
- **Problem:**
  GA4 and AdSense query builders exist in `packages/analytics`, but there are no Google OAuth endpoints or synchronization jobs.
- **Required Changes:**
  1. Implement Google OAuth 2.0 flow with `analytics.readonly` and `adsense.readonly` scopes.
  2. Securely store Google refresh token in `IntegrationCredential` table with AES-256-GCM encryption.
  3. Create daily cron job in BullMQ worker (`0 2 * * *`):
     - Pull sessions, pageviews, and bounce rates by UTM source (`utm_source=pinterest`).
     - Pull daily AdSense revenue per ad client.
     - Attribute revenue to Pins using first-touch / last-touch models from `packages/analytics`.
     - Persist aggregated metrics to PostgreSQL `DailyMetric` and `PinMetric` tables.
  4. Update Analytics UI to display real synchronized data.
- **Relevant Files:**
  - `apps/api/src/controllers/analytics.controller.ts`
  - `apps/api/src/services/google.service.ts` (New)
  - `packages/analytics/src/`
  - `apps/web/src/app/(dashboard)/analytics/page.tsx`
- **Acceptance Criteria:**
  - User connects Google account via OAuth.
  - GA4 property picker loads available web properties.
  - Worker syncs traffic and revenue records daily.
  - Analytics dashboard displays real traffic attribution graphs.
- **Dependencies:** Milestone 2, Milestone 4.

---

### Milestone 7: Production Hardening, Security, & Deployment (P1)

- **Priority:** P1
- **Problem:**
  PostCSS vulnerability reported by `pnpm audit`. Missing CSRF protection. Lack of end-to-end integration tests.
- **Required Changes:**
  1. Resolve PostCSS vulnerability via `pnpm.overrides` or Next.js patch update.
  2. Enable CSRF double-submit cookie protection on all API mutation endpoints.
  3. Configure production CORS origin strictly to domain name.
  4. Write Playwright E2E suite covering:
     - User login.
     - Website import.
     - Creative generation.
     - Review queue approval.
  5. Multi-stage Dockerfile optimizing frontend and backend container builds (<150MB each).
- **Relevant Files:**
  - `package.json` (Root overrides)
  - `apps/api/src/main.ts`
  - `docker-compose.prod.yml` (New)
  - `Dockerfile.web`, `Dockerfile.api`, `Dockerfile.worker`
  - `tests/e2e/*` (New)
- **Acceptance Criteria:**
  - `pnpm audit` reports 0 vulnerabilities.
  - Playwright E2E test passes against live Docker containers.
  - System boots seamlessly via `docker compose up -d` with automated migrations and seed data.
- **Dependencies:** All previous milestones.

---

## 3. Implementation Schedule & Effort Estimation

| Milestone | Description | Priority | Estimated Days | Key Prerequisite |
| :--- | :--- | :---: | :---: | :--- |
| **M1** | Database Migration & Prisma Seed | P0 | 1–2 days | Docker / Postgres |
| **M2** | API Controller Wiring & Argon2id Auth | P0 | 2–3 days | Milestone 1 |
| **M3** | Frontend API Client & State Removal | P0 | 3–4 days | Milestone 2 |
| **M4** | BullMQ & Redis Worker Daemon | P0 | 2–3 days | Milestone 1, 2 |
| **M5** | Pinterest OAuth 2.0 & PNG Publishing | P0 | 3–4 days | Milestone 2, 4 |
| **M6** | Google OAuth & Analytics Sync | P1 | 2–3 days | Milestone 2, 4 |
| **M7** | Security Hardening & E2E Verification | P1 | 2 days | All Milestones |
| **Total** | **Full Production Readiness** | | **15–21 Days** | |

---

## 4. Immediate Next Step

To begin turning PinPilot AI into a working product, execute **Milestone 1**:
1. Run PostgreSQL locally or via Docker.
2. Execute `pnpm --filter @pinpilot/database prisma migrate dev --name init`.
3. Create the database seed script to populate initial administrative credentials and system configuration.
