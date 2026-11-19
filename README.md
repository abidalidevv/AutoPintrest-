# PinPilot AI — Pinterest Content Operations Platform

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7+-blue.svg)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-15-black.svg)](https://nextjs.org/)
[![Turborepo](https://img.shields.io/badge/Turborepo-2.x-red.svg)](https://turbo.build/)
[![Prisma](https://img.shields.io/badge/Prisma-6.x-emerald.svg)](https://www.prisma.io/)
[![Vitest](https://img.shields.io/badge/Tests-Passing-brightgreen.svg)](https://vitest.dev/)

**PinPilot AI** is a self-hosted, GUI-driven content engine that ingests articles from multiple digital properties (WordPress REST, RSS/Atom, XML Sitemaps), synthesizes diverse, high-converting Pinterest Pin concepts using multi-model AI (OpenAI & Google Gemini), renders high-definition image assets via code-driven graphic templates, and publishes through the **official Pinterest API v5** on an intelligent schedule.

Downstream, the platform measures real organic visitors through Google Analytics 4 (Data API) and pairs it with Google AdSense (Management API) to attribute genuine revenue and calculate net unit economics per creative, article, and campaign.

---

## Architecture & Monorepo Structure

The project is structured as a high-performance **pnpm workspaces** monorepo orchestrated by **Turborepo**:

```
pinpilot-ai/
├── apps/
│   ├── web/                    # Next.js 15 App Router GUI (Tailwind, shadcn/ui, Recharts)
│   ├── api/                    # NestJS REST API Gateway & Swagger OpenAPI docs
│   └── worker/                 # Standalone BullMQ Background Worker Daemon
├── packages/
│   ├── database/               # Prisma Schema (30+ Models), Migrations & Client Export
│   ├── shared/                 # TypeScript Interfaces, DTOs, Enums, Zod Schemas & DEMO data
│   ├── config/                 # Environment Validation via Zod with runtime fallbacks
│   ├── ai/                     # Text & Vision Adapters (OpenAI, Gemini), Cost Calculator
│   ├── pin-render/             # Graphic Engine (8 Templates, 2:3 ratio 1000x1500, SVG/PNG)
│   ├── integrations/           # SSRF Guard, Pinterest API v5, WordPress REST, RSS Parser
│   └── analytics/              # UTM Builder, GA4 Session Attribution, Net Profit Calculator
├── docs/                       # Complete Architectural & Engineering Documentation Suite
├── tests/                      # Automated Vitest Test Suite (Auth, SSRF, UTM, Economics, Render)
├── docker-compose.yml          # Local PostgreSQL 16 & Redis 7 services
└── DEVELOPMENT_STATUS.md       # Live Milestone Tracking Document
```

---

## Quickstart & Local Setup

### 1. Prerequisites
- **Node.js:** `v20.x` or later (tested on `v26.13.0`)
- **pnpm:** `v10.x` or later
- **Docker & Docker Compose:** Optional for local PostgreSQL and Redis

### 2. Installation
```bash
# Clone the repository and install all workspace dependencies
pnpm install
```

### 3. Environment Configuration
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

### 4. Database & Storage Services (Optional Local Docker)
```bash
docker compose up -d
```

### 5. Generate Prisma Database Client
```bash
pnpm db:generate
```

### 6. Run Automated Tests
```bash
pnpm test
```
*Current status: 5 test suites, 13 automated tests passing with 0 failures.*

### 7. Run Complete Application in Development
```bash
pnpm dev
```
- **Web Dashboard:** [http://localhost:3000](http://localhost:3000)
- **API Gateway:** [http://localhost:4000/api/v1](http://localhost:4000/api/v1)
- **Swagger OpenAPI Documentation:** [http://localhost:4000/api/docs](http://localhost:4000/api/docs)

---

## Core Product Capabilities

1. **Website & Feed Ingestion Engine:**
   - Ingests articles from WordPress REST API (`/wp-json/wp/v2/posts`), RSS/Atom feeds, and Sitemaps.
   - **SSRF Guard Protection:** Pre-resolves DNS and blocks all RFC 1918 private subnets, loopbacks (`127.0.0.1`), and cloud metadata endpoints (`169.254.169.254`). Maximum 3 redirect hops.
2. **AI Content Studio & Diversity Planner:**
   - Provider-agnostic text and vision interfaces supporting Google Gemini and OpenAI.
   - Synthesizes 8–15 distinct angles per article (Listicle, How-To, Mistakes to Avoid, Actionable Tips, Checklist).
3. **Pin Template Design Engine:**
   - Renders 1000×1500px assets (exact 2:3 Pinterest aspect ratio) across 8 curated typographic families.
4. **Automated Quality Gate (0–100 Scoring):**
   - Evaluates destination relevance, accuracy, legibility, and keyword positioning.
   - Hard-fail rules block broken URLs, duplicate image hashes, and policy violations.
5. **Intelligent Scheduling & Circuit Breaker:**
   - Smart slot planner enforces minimum 24-hour spacing between identical URLs.
   - Account warm-up mode automatically ramps daily volume.
   - Circuit breaker auto-pauses queues on repeated 429 or auth errors.
6. **Dry-Run Mode & Export Pack:**
   - Global dry-run mode allows full pipeline execution without calling external Pinterest endpoints.
   - Generates a downloadable ZIP of high-res images and a companion bulk-upload CSV for Pinterest's native scheduler.
7. **Transparent Downstream Attribution:**
   - Upstream Pinterest clicks and downstream GA4 sessions are rendered as separate columns and never conflated.
   - Creative-level revenue is explicitly labeled `ESTIMATED ALLOCATION`.

---

## Documentation Index

All detailed engineering specifications and runbooks are available in the [`docs/`](file:///c:/Users/Ali/Desktop/pintrest/docs) directory:

- [**DEVELOPMENT_STATUS.md**](file:///c:/Users/Ali/Desktop/pintrest/DEVELOPMENT_STATUS.md) — Live milestone tracking and progress logs.
- [**docs/ARCHITECTURE.md**](file:///c:/Users/Ali/Desktop/pintrest/docs/ARCHITECTURE.md) — High-level system architecture, Mermaid topology, state machines.
- [**docs/ERD.md**](file:///c:/Users/Ali/Desktop/pintrest/docs/ERD.md) — Database schema, Mermaid ERD, 30+ relational domain models.
- [**docs/API_ENDPOINTS.md**](file:///c:/Users/Ali/Desktop/pintrest/docs/API_ENDPOINTS.md) — RESTful contracts, schemas, RFC 7807 error format.
- [**docs/SECURITY.md**](file:///c:/Users/Ali/Desktop/pintrest/docs/SECURITY.md) — AES-256-GCM token encryption, Argon2id, SSRF Guard threat model.
- [**docs/RISK_REGISTER.md**](file:///c:/Users/Ali/Desktop/pintrest/docs/RISK_REGISTER.md) — Risk matrix, probability/impact scoring, contingencies.
- [**docs/IMPLEMENTATION_PLAN.md**](file:///c:/Users/Ali/Desktop/pintrest/docs/IMPLEMENTATION_PLAN.md) — Implementation roadmap across milestones M0 through M10.
- [**docs/PINTEREST_ACCESS_CHECKLIST.md**](file:///c:/Users/Ali/Desktop/pintrest/docs/PINTEREST_ACCESS_CHECKLIST.md) — Standard Access application guide and video script.
- [**docs/RUNBOOK.md**](file:///c:/Users/Ali/Desktop/pintrest/docs/RUNBOOK.md) — Daily operational health checks, pause controls, and recovery SOPs.
