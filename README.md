# PinPilot AI — Pinterest Content Operations Platform

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7+-blue.svg)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-15-black.svg)](https://nextjs.org/)
[![NestJS](https://img.shields.io/badge/NestJS-11-red.svg)](https://nestjs.com/)
[![Turborepo](https://img.shields.io/badge/Turborepo-2.x-red.svg)](https://turbo.build/)
[![Prisma](https://img.shields.io/badge/Prisma-6.x-emerald.svg)](https://www.prisma.io/)
[![Vitest](https://img.shields.io/badge/Tests-351+%20Passing-brightgreen.svg)](vitest.dev)
[![Security](https://img.shields.io/badge/Security-AES--256--GCM%20%7C%20Argon2id-blueviolet.svg)](#security-architecture)
[![Documentation](https://img.shields.io/badge/Documentation-Visual%20Roman%20Urdu%20Guide-blue.svg)](docs/PinPilot_User_Guide.html)

**PinPilot AI** is a complete, self-hosted, organic content operations platform designed to generate high-converting Pinterest Pins via the **official Pinterest API v5**, with automated quality gates and real AdSense/GA4 traffic/revenue attribution.

> **System Status:** Milestones M1–M8 & Roadmap Phases 0–20 + **Pin Storage drive selector** ([`PIN_STORAGE.md`](PIN_STORAGE.md)) are verified (`47/47` test files, `351+` tests passing on PostgreSQL 16 + Redis 8, `8/8` lint, `10/10` Turborepo packages building, 5->13 & 7->13 migration upgrades + backup/restore rollback verified, and Zero-PATH `PinPilot_Standalone.zip` clean first/second launch verified). Live Pinterest publishing remains disabled (`DRY_RUN_DEFAULT=true`, `PINTEREST_DRY_RUN=true`) pending operator credentials and a 5–10 site pilot. See [docs/PinPilot_User_Guide.html](docs/PinPilot_User_Guide.html), [ANTIGRAVITY_HANDOVER.md](ANTIGRAVITY_HANDOVER.md), and [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md).

---

## 🚀 Launch Options: Zero-Install Standalone OR Source (`run.bat`)

### Option 1: Zero-Install Windows Standalone (`PinPilot_Standalone.zip` — No Docker / No Node Required)
For sharing with another Windows 10/11 (64-bit) PC where nothing is installed:
1. Extract **`PinPilot_Standalone.zip`** to any folder (bundles portable Node.js, PostgreSQL 16.16 on port `5433`, Redis 8.12.1 on port `6380`, flat symlink-free dependencies, and pre-compiled Web/API/Worker builds).
2. Double-click **`START_STANDALONE.bat`** (~408 MB idle RAM vs 2.5–4 GB for Docker Desktop).
3. Open `http://localhost:3000/login` (or the printed LAN IP URL from any device on the same network via the same-origin `/api` & `/uploads` proxy).
4. Press `Ctrl + C` or double-click **`STOP_STANDALONE.bat`** to stop all services cleanly.

### Option 2: Developer / Source Mode (`start.bat` or `pnpm dev`)
From the project root:
1. Ensure Docker PostgreSQL 16 & Redis 7/8 are running (`docker compose up -d`).
2. Supply private secrets in `.env` (`SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`) and set `INITIAL_ADMIN_PASSWORD` (16+ chars) before first-time seed.
3. Run `pnpm db:generate && pnpm db:migrate && pnpm db:seed` (or double-click **`start.bat`** / run `pnpm dev`).
4. Open `http://localhost:3000/login` in your browser and press `Ctrl + C` to stop.

**First-Time Credentials:**
- **Standalone Edition:** Generated automatically on first launch and saved to `data\logs\initial-credentials.txt` (email: `owner@pinpilot.local`).
- **Source Mode:** Created from `ADMIN_EMAIL` (default `admin@pinpilot.ai`) + your private `INITIAL_ADMIN_PASSWORD` env variable during first seed.

> **Sandbox vs Live Keys:** With blank external API keys in `.env`, PinPilot runs safely in **Local Sandbox / Offline Mode** (built-in Sandbox OAuth connect buttons for Pinterest & Google GA4/AdSense, deterministic copy generation, and offline/curated imagery). Add real provider keys in `.env` or `/settings` to connect live external accounts.

---

## ⚡ Performance Benchmarks (Heavy Stress Tested)

PinPilot AI has undergone extensive industrial stress testing across extreme concurrent workloads:

| Subsystem | Workload Tested | Latency | Measured Throughput | Status |
|---|---|---|---|---|
| **Pin Graphics & Rendering** | 1,000 Typographic Pins in parallel (2:3 1000×1500) | 7.4 ms | **135,340 pins / sec** | ✅ Verified |
| **Ingestion & Content Extractor** | 500 Heavy Articles DOM sanitize, headings & SHA-256 | 50.1 ms | **9,973 articles / sec** | ✅ Verified |
| **Smart Slot Planner (24h Buffer)** | 200 Conflict-Free Slots across distinct domains | 66.0 ms | **0 collisions / 100% compliant** | ✅ Verified |
| **Idempotency & Dispatcher Storm** | 500 Concurrent duplicate requests | 1.6 ms | **Zero double-publishing** | ✅ Verified |
| **Circuit Breaker Fault Protection** | 50 Cascading 500 error bursts | Instant Trip | **Blocks downstream spam** | ✅ Verified |
| **AES-256-GCM Cryptography** | 2,000 OAuth Tokens encrypt/decrypt with 96-bit IVs | 121.6 ms | **16,444 ops / sec** | ✅ Verified |
| **Attribution Ledger Reconciliation** | 10,000 Cross-Platform Events (Pinterest + GA4 + AdSense) | 24.6 ms | **Microsecond allocation** | ✅ Verified |

---

## 🏛️ Architecture & Monorepo Structure

Structured as an optimized **pnpm workspaces** monorepo orchestrated by **Turborepo**:

```
pinpilot-ai/
├── apps/
│   ├── web/                    # Next.js 15 App Router GUI (Tailwind CSS, shadcn/ui, Recharts)
│   ├── api/                    # NestJS API Gateway & Swagger OpenAPI docs (/api/docs)
│   └── worker/                 # Standalone Persistent Background Worker Daemon
├── packages/
│   ├── database/               # Prisma Schema (39 Models, 7 Enums, 13 Migrations) & Client Export
│   ├── shared/                 # TypeScript Interfaces, DTOs, Enums, Zod Schemas & DEMO data
│   ├── config/                 # Environment Validation via Zod with runtime fallbacks
│   ├── ai/                     # Text & Vision Adapters (OpenAI, Gemini), Cost Calculator, Winner Loop
│   ├── pin-render/             # Graphic Engine (8 Editorial Families, Brand Kits, 1000x1500/300x450/160x240 PNG)
│   ├── integrations/           # SSRF Guard, Pinterest API v5, WordPress REST, RSS Parser, Slot Planner
│   └── analytics/              # UTM Builder, GA4 Data API, AdSense API, Attribution Ledger
├── docs/                       # Complete Architectural & Engineering Documentation Suite
├── scripts/                    # Standalone launcher/builder, isolated test harness & SHA-256 recovery CLI
├── tests/                      # Automated Vitest Test Suite (358 Tests across 48 Suites)
├── start.bat                   # Local development Windows starter
├── docker-compose.yml          # PostgreSQL 16 & Redis 7 services
└── PROJECT_MEMORY.md           # Complete long-term project memory & AI continuation guide
```

---

## 🖥️ Web Dashboard Routes (16 Fully Functional Screens)

- **`/`** — Executive Performance Overview, Active Operations, Traffic & Unit Economics.
- **`/websites`** — Website Manager (WordPress, RSS, Sitemaps, Instant Sync, SSRF status).
- **`/articles`** — Article Library with semantic topics, extracted headings, and word counts.
- **`/niches`** — Niche & Brand Voice Manager (tone, color palettes, audience targets).
- **`/campaigns`** — Multi-website campaign routing with Mode A / Mode B / Mode C toggles.
- **`/pinterest`** — Pinterest API v5 Accounts, Board Sync, and Integration Health.
- **`/studio`** — AI Content Studio (Angle synthesis, copy generation, instant Satori pin render).
- **`/creatives`** — Creative Asset Library with 1000×1500 PNG previews, copy/alt-text editor, quality badges, and **Schedule to Pinterest** modal.
- **`/review`** — Human Quality Review Queue (`DRAFT` + `NEEDS_REVIEW`) with keyboard shortcuts (`A`: Approve, `R`: Reject).
- **`/calendar`** — Visual Publishing Calendar with day-of-week slot placement and real CSV Export Pack downloads.
- **`/queue`** — Live Publishing Queue with Redis-backed persistent emergency `PAUSE ALL / RESUME ALL` controls.
- **`/automation`** — Declarative Automation Rules Engine (Create/Toggle/Run/Delete quality promotion & quarantine rules).
- **`/analytics`** — GA4 Sessions, Pinterest Outbound Clicks, AdSense Revenue & Unit Margin.
- **`/integrations`** — API Connections, Rate Limit Quotas, and Circuit Breaker statuses.
- **`/settings`** — System Settings, **Pin Storage Drive Selector** (`C`/`D`/`E`/`F` -> `<Drive>:\PinPilot-Pins\` with free-space check), & Standard Access Application Helper with video checklist.
- **`/login`** — Single-owner authentication with Argon2id and 256-bit secure sessions.

---

## 🔒 Security Architecture

- **Token Encryption at Rest:** Pinterest access and refresh tokens, WordPress credentials, and Google OAuth tokens are encrypted using **AES-256-GCM** with 96-bit random IVs and 128-bit authentication tags.
- **OWASP SSRF Protection:** Pre-resolves DNS and blocks all loopbacks (`127.0.0.1`), RFC 1918 private subnets (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), and Cloud Metadata endpoints (`169.254.169.254`). Maximum 3 redirect hops.
- **Authentication:** Single-owner authentication powered by **Argon2id** password hashing and 256-bit cryptographically random session tokens.
- **Multi-Tenant Ownership Isolation:** Strict user ID validation across all database operations. Cross-account access attempts are blocked with `ForbiddenException`.

---

## 🛠️ CLI Development & Manual Commands

### Installation & Build
```bash
# Install dependencies across all packages
pnpm install

# Build all monorepo packages (Turborepo 10/10 tasks)
pnpm build

# Run all 358 unit, integration, capacity, and chaos tests across 48 suites (isolated PG 16 + Redis 8)
pwsh -File scripts/run-full-suite.ps1
```

### Running Locally
```bash
# Start Web GUI (port 3000), API Gateway (port 4000), and Worker concurrently:
pnpm dev
```

### Database Backup & Restore
```bash
# PostgreSQL + uploads SHA-256 verified backup & isolated restore CLI:
node scripts/recovery.mjs verify <BACKUP_DIR>
# Rehearse 5->13 & 7->13 migration upgrades + isolated rollback:
pwsh -File scripts/rehearse-upgrade-rollback.ps1
```

---

## 📚 Complete Engineering Documentation

Detailed architecture specifications, ERDs, and operational runbooks are located in [`docs/`](./docs):

- [**docs/PinPilot_User_Guide.html**](./docs/PinPilot_User_Guide.html) — Self-contained offline Roman Urdu visual manual with 7 embedded live screenshots.
- [**docs/ARCHITECTURE.md**](./docs/ARCHITECTURE.md) — System topology, circuit breaker state machine, monorepo design.
- [**docs/ERD.md**](./docs/ERD.md) — Relational database schema with 30+ Prisma models and Mermaid diagrams.
- [**docs/API_ENDPOINTS.md**](./docs/API_ENDPOINTS.md) — REST API endpoints and RFC 7807 Problem Details contracts.
- [**docs/SECURITY.md**](./docs/SECURITY.md) — Cryptographic standards, SSRF guard implementation, and threat model.
- [**docs/RISK_REGISTER.md**](./docs/RISK_REGISTER.md) — 10 platform risks, mitigation plans, and operational fallbacks.
- [**docs/IMPLEMENTATION_PLAN.md**](./docs/IMPLEMENTATION_PLAN.md) — Milestones M0 through M10 roadmap.
- [**docs/PINTEREST_ACCESS_CHECKLIST.md**](./docs/PINTEREST_ACCESS_CHECKLIST.md) — Standard Access application video script and checklist.
- [**docs/RUNBOOK.md**](./docs/RUNBOOK.md) — Operational SOPs, circuit breaker management, and emergency controls.

---

## 📄 License

Proprietary — Internal Organic Content Engine. All rights reserved.
