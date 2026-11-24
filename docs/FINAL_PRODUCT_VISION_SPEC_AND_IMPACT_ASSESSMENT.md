# PINPILOT AI — FINAL PRODUCT VISION SPECIFICATION & ARCHITECTURAL IMPACT ASSESSMENT
## Bulk AI Pin Generation, Inventory Management & Pinterest Automation Platform

**Document Version:** 3.0  
**Status:** Architecture Clarification & Impact Assessment  
**Date:** November 23, 2026  
**Governing Rule:** Architecture & Roadmap Definition Only. Zero code changes performed during this clarification task. Awaiting explicit user approval before execution.

---

## 1. Executive Summary & Clarified Product Vision

This specification formally supersedes the previous assumption that PinPilot AI is an article-to-Pin repurposing tool or website scraper.

**PinPilot AI is an enterprise-grade AI content generation, visual creative synthesis, bulk inventory curation, scheduling, and analytics platform for Pinterest.**

### Primary Workflow
The user does **not** connect websites for scraping, crawl articles, scan sitemaps, or rely on existing published website copy. Instead, the user provides a high-level creative brief, topic, keywords, and a destination website URL. The platform's AI engine autonomously synthesizes a massive inventory of original, SEO-optimized, visually diverse 2:3 Pinterest Pins (1000 × 1500 px) in bulk batches.

The user then uses a high-throughput curation desk to review quality scores, inspect designs, and select the specific Pins they wish to publish. PinPilot automates the scheduling and publishing of those user-selected Pins through authorized Pinterest Business API integrations while calculating end-to-end unit economics (traffic, AdSense revenue, and AI generation costs).

```mermaid
flowchart LR
    subgraph Input ["1. User Campaign Input"]
        Brief["Topic / Campaign Brief"]
        Niche["Niche & Audience"]
        Keywords["Target Keywords"]
        DestURL["Destination Website URL"]
        Brand["Brand Colors & Logo"]
        Count["Creative Count (20 - 500+)"]
    end

    subgraph AIEngine ["2. AI Content & Creative Engine"]
        Ideator["Angle & Hook Synthesizer<br/>(Educational, Listicle, Inspirational)"]
        Copywriter["SEO Title & Description Generator"]
        Composer["2:3 Layout & Typography Composer<br/>(1000x1500 SVG/Canvas Templates)"]
        ImageGen["AI Background Imagery / Assets"]
        QualityGate["Quality & Readability Gate<br/>(Duplicate & pHash Detection)"]
    end

    subgraph Inventory ["3. Inventory & Curation"]
        Drafts["Draft Creative Inventory<br/>(Batch Tagged, Scored)"]
        Curator["Bulk Selection & Review Desk<br/>(User Chooses Pins to Publish)"]
    end

    subgraph Dispatch ["4. Authorized Scheduling & Dispatch"]
        Scheduler["Smart Slot Planner<br/>(Spacing & Anti-Collision)"]
        PinterestAPI["Official Pinterest API v5<br/>(Multiple Business Accounts & Boards)"]
    end

    subgraph Analytics ["5. Attribution & Unit Economics"]
        Metrics["Pinterest Metrics<br/>(Impressions, Saves, Outbound Clicks)"]
        GA4["GA4 Sessions & AdSense Revenue"]
        Cost["AI Generation & Infra Cost Ledger"]
    end

    Input --> AIEngine
    Ideator --> Copywriter --> Composer --> ImageGen --> QualityGate --> Drafts
    Drafts --> Curator
    Curator -->|User Explicitly Selects| Scheduler
    Scheduler --> PinterestAPI
    PinterestAPI --> Metrics
    Metrics --> Analytics
    GA4 --> Analytics
    Cost --> Analytics
```

---

## 2. Core Functional Requirements

### 2.1 Minimum User Input (Campaign Setup)
To launch a generation run, the user provides:
1. **Destination Website URL:** The target link where Pinterest visitors will be directed (e.g. `https://mybakingbrand.com/recipes/artisan-sourdough`). *The platform never crawls or scrapes this URL.*
2. **Niche / Category:** Target vertical (e.g., Artisan Baking, Home Decor, Personal Finance).
3. **Topic or Campaign Brief:** Core prompt or concept (e.g., "5 Common Sourdough Scoring Mistakes and How to Fix Them").
4. **Target Keywords (Optional):** Seed keywords for Pinterest search intent (e.g., `sourdough scoring, open crumb, dutch oven bread`).
5. **Creative Count:** Target volume of distinct concepts to generate (e.g., 10, 25, 50, 100, 500+).
6. **Brand Style & Logo (Optional):** Hex color codes, brand display name, and optional logo overlay URL.
7. **Visual Style & Audience Instructions (Optional):** Specific aesthetic directions (e.g., "Warm rustic kitchen, morning natural lighting, bold serif titles").

### 2.2 AI Content Synthesis Engine
The content engine synthesizes original Pinterest copy without needing existing blog articles:
- **Angle Diversity:** Automatically divides the requested batch across proven content angles:
  - *Educational / How-To:* Step-by-step guidance and technical tips.
  - *Listicle / Curated:* Numbered tips, recommendations, tools.
  - *Problem / Solution:* Addressing specific user pain points and mistakes.
  - *Inspirational / Aesthetic:* Visual aspirations and lifestyle appeal.
  - *Commercial / Intent:* Buyer guides, gift ideas, product roundups.
- **SEO Optimization:** 
  - Click-worthy titles under 100 characters with natural keyword placement.
  - Compelling descriptions (250–500 chars) with search terms and clear calls-to-action (CTA).
  - Hashtags and Pinterest search tags.
  - Clear, honest hooks—no exaggerated claims or false virality promises.
- **Provider Abstraction:** Configurable adapters for OpenAI (GPT-4o / GPT-4o-mini) and Google Gemini (Gemini 2.5 Flash / Pro).

### 2.3 2:3 Visual Creative Engine
- **Strict Format:** Exactly 1000 × 1500 pixels (standard Pinterest 2:3 vertical aspect ratio).
- **Template System:** Multiple code-driven templates utilizing Satori, Sharp, and Canvas:
  - Minimalist Bold Headline
  - Editorial Split-Screen Card
  - Step-by-Step Multi-Card
  - High-Contrast Pill Overlay
  - Clean Recipe / Checklist Frame
- **Visual Assets:** Dynamic background generation using AI image models (e.g. DALL-E 3 / Imagen / Flux) or stylized typographical vector layouts.
- **Quality & Policy Enforcement:**
  - Font contrast and text readability verification.
  - Image perceptual hash (pHash) and SHA-256 duplicate detection.
  - Safe text margins (safe zones avoiding Pinterest UI overlay buttons).

### 2.4 Scalable Bulk Inventory & Curation Workflow
To handle thousands of generated creatives efficiently:
- **Inventory Lifecycle States:**
  $$\text{DRAFT (Generated Inventory)} \longrightarrow \text{USER\_SELECTED} \longrightarrow \text{SCHEDULED} \longrightarrow \text{PUBLISHED}$$
  *(With auxiliary states: `REJECTED`, `FAILED`, `ARCHIVED`).*
- **Bulk Selection Interface:**
  - Grid and table views with batch selection checkboxes.
  - "Select Top N by Quality Score" one-click action.
  - Filter by angle, quality score, topic, or date.
- **User Choice Mandate:** Pins are **never** scheduled or published autonomously without explicit operator selection.

### 2.5 Pinterest Scheduling & Multi-Account Architecture
- **Official Pinterest API v5:** Strict compliance with developer terms and rate limits.
- **Multi-Account Organization:** Support multiple authorized Pinterest business accounts, each maintaining its own:
  - OAuth 2.0 encrypted tokens.
  - Board hierarchies and board mappings.
  - Independent publishing schedules and queue slots.
  - Separate analytics telemetry.
- **Destination Link Groups:** Website profiles serve as destination URL presets and UTM tracking groups, completely detached from scraping or crawling.
- **Strict Compliance:** Zero account farms, zero proxy rotators, zero fingerprint spoofing, and zero automated evasion tactics.

### 2.6 Full Attribution & Unit Economics
- **Pinterest Metrics:** Pin impressions, saves (repins), outbound clicks, and CTR per creative and campaign.
- **Downstream Analytics:** GA4 sessions and verified Google AdSense revenue.
- **Cost Accounting:**
  - AI token generation costs (input/output prompt accounting).
  - AI image generation costs.
  - Storage and infrastructure overhead.
  $$\text{Net Profit} = (\text{AdSense Revenue} + \text{Attributed Value}) - (\text{AI Generation Costs} + \text{Infra Costs})$$

---

## 3. Architectural Impact Assessment

### 3.1 What Remains 100% Reusable (Preserved Assets)

The foundation built in M1, M2, and previous modules is robust and remains directly reusable:

| Layer / Component | File / Location | Status | Reuse Rationale |
|---|---|---|---|
| **Authentication & Sessions** | `apps/api/src/services/auth.service.ts`<br/>`apps/api/src/guards/auth.guard.ts` | **100% Reusable** | Argon2id password hashing, HttpOnly cookie sessions, user role authorization (`OWNER`, `ADMIN`). |
| **Audit Logging** | `apps/api/src/services/audit.service.ts` | **100% Reusable** | Tracks every system event, campaign creation, and bulk status update. |
| **Niche Domain** | `apps/api/src/services/niches.service.ts`<br/>`packages/database/prisma/schema.prisma` (`Niche`) | **100% Reusable** | Niche modeling already stores audience profiles, target country, language, brand voice, visual style, and keyword seeds! |
| **Pinterest Integration** | `apps/api/src/controllers/pinterest.controller.ts`<br/>`packages/integrations/src/pinterest-client.ts` | **100% Reusable** | Encrypted OAuth tokens (`EncryptedToken`), board syncing, and rate-limited API dispatchers. |
| **Publishing Queue & Calendar** | `apps/api/src/controllers/publishing.controller.ts`<br/>`packages/database/prisma/schema.prisma` (`PublishingQueue`, `ScheduleSlot`) | **100% Reusable** | Queue state, time-slot scheduling, master pause/resume switch, and offline export package generation. |
| **Analytics & Attribution** | `apps/api/src/controllers/analytics.controller.ts`<br/>`packages/analytics/` | **100% Reusable** | Aggregates impressions, saves, clicks, GA4 sessions, and AdSense revenue. |
| **Quality Check & pHash** | `packages/ai/src/quality-gate.ts`<br/>`packages/database/prisma/schema.prisma` (`QualityCheck`, `MediaAsset`) | **100% Reusable** | 1000x1500 image dimension checks, pHash duplicate prevention, readability scoring. |
| **Graphic Pin Renderer** | `packages/pin-render/src/` | **100% Reusable** | 2:3 aspect ratio templates (1000 × 1500), typography overlays, brand badges, and SVG generation. |
| **Core Database Infrastructure** | `packages/database/prisma/schema.prisma`<br/>Docker PostgreSQL 16 container | **100% Reusable** | PostgreSQL relational persistence and migrations remain the single source of truth. |

---

### 3.2 What Needs Schema Adaptation (Minimum Database Changes)

To support original content generation without articles, only **minimal schema adjustments** are required:

1. **Decouple `PinCreative` from Mandatory `Article`:**
   - **Current Schema:** `articleId String @map("article_id")` (non-nullable foreign key).
   - **Change:** Make `articleId String?` optional in `PinCreative`.
   - **Benefit:** Allows `PinCreative` to be instantiated directly from a `Campaign` with its own `destinationUrl`, completely removing any requirement for an article.
2. **Enhance `Campaign` Model for Bulk Generation:**
   - Add campaign brief fields:
     - `topicBrief String? @db.Text @map("topic_brief")`
     - `targetKeywords String[] @default([]) @map("target_keywords")`
     - `destinationUrl String? @map("destination_url")`
     - `brandColors String[] @default([]) @map("brand_colors")`
     - `brandLogoUrl String? @map("brand_logo_url")`
     - `visualStyle String? @map("visual_style")`
     - `audienceInstructions String? @map("audience_instructions")`
3. **Add `GenerationBatch` Model (Optional Tracking):**
   - Tracks bulk runs: `batchId`, `campaignId`, `requestedCount`, `generatedCount`, `tokenCostUsd`, `status` (`PENDING`, `COMPLETED`, `FAILED`).
4. **Refocus `Website` Model:**
   - Retain `Website` as a **Destination Link Profile** (`domain`, `baseUrl`, `defaultUtmTemplate`, `brandColors`, `brandLogoUrl`).
   - Deprecate crawler-specific fields (`platform`, `rssUrl`, `sitemapUrl`, `wpRestUrl`, `lastSyncAt`) without breaking existing foreign keys.

---

### 3.3 What Needs API & Backend Service Adaptation

1. **`CampaignsService` & `CampaignsController`:**
   - Update `CreateCampaignDto` to accept `topicBrief`, `targetKeywords`, `destinationUrl`, `brandColors`, `brandLogoUrl`, `visualStyle`, `audienceInstructions`.
   - Add endpoint `POST /campaigns/:id/generate` accepting `{ count: number }` to trigger bulk concept & creative generation.
2. **`CreativesService` & `CreativesController`:**
   - Update `create()` method so `articleId` is optional; `campaignId` and `destinationUrl` are required.
   - Add bulk curation endpoints:
     - `POST /creatives/bulk-select`: Mark a list of draft creatives as `USER_SELECTED`.
     - `POST /creatives/bulk-schedule`: Move selected creatives into `SCHEDULED` status assigned to specific boards and timeslots.
3. **`WebsitesService`:**
   - Streamline into a simple Destination Domain Manager (Add domain, configure base URL, manage default UTM parameters). Remove all web scraping and crawler routines.
4. **Articles Service & Controller:**
   - Kept dormant/optional; removed from all core navigation and campaign pipelines.

---

### 3.4 What Needs Frontend Adaptation (`apps/web`)

1. **Navigation Structure:**
   - **Primary Sidebar:**
     - 📊 **Overview** (`/`)
     - 🚀 **Campaigns & Bulk Generator** (`/campaigns`)
     - 🎨 **Creative Inventory** (`/creatives` — All generated drafts, filtered by campaign/batch)
     - ✅ **Curation & Selection Desk** (`/review` — High-throughput selection and board assignment)
     - 📅 **Schedule & Queue** (`/queue` and `/calendar` — Scheduled and queued Pins)
     - 📌 **Pinterest Accounts** (`/pinterest` — Accounts, boards, OAuth connection)
     - 🌐 **Destination Sites** (`/websites` — Destination URLs & link presets)
     - 🎯 **Niches & Brands** (`/niches` — Brand voice, target demographics, seed keywords)
     - 📈 **Analytics & Unit Economics** (`/analytics` — Clicks, impressions, AdSense, AI costs)
     - ⚙️ **Settings & Diagnostics** (`/settings`, `/integrations`)
2. **Campaign Creation & Bulk Generation Flow:**
   - A modern multi-step modal or wizard:
     1. *Core Setup:* Campaign Name, Destination URL (or select from Destination Sites), Niche.
     2. *Creative Brief:* Topic prompt, target keywords, audience instructions.
     3. *Visual & Brand:* Brand colors, logo, template styles.
     4. *Batch Size:* Number of concepts to generate (e.g. 10, 25, 50, 100).
     5. *Launch Generation:* Instant background dispatch with live progress indicators.
3. **Curation & Selection Desk (`/review`):**
   - Multi-select bulk actions: "Select All Above Score 80", "Bulk Select Angle: How-To", "Bulk Assign to Board X".
   - Visible confirmation of user selection before scheduling.

---

## 4. Revised Milestone Plan & M3 Scope

### Status of Previous Milestones
- **M0 (Architecture & Planning):** Completed. Updated with this document.
- **M1 (PostgreSQL Database Persistence):** Completed. Schema, migrations, seed, Docker Compose active and healthy.
- **M2 (Backend API Integration & Authentication):** Completed. NestJS controllers, domain services, ownership isolation, Argon2id auth, HttpOnly cookies verified.

### Scope for M3: Bulk AI Generation & Curation Foundation

Under this clarified vision, Milestone M3 focuses on establishing the **Bulk Content Generation & Curation Pipeline**:

1. **Minimal Database Schema Migration:**
   - Make `PinCreative.articleId` optional (`String?`).
   - Add campaign brief fields (`topicBrief`, `targetKeywords`, `destinationUrl`, `brandColors`, `brandLogoUrl`, `visualStyle`) to `Campaign`.
   - Run safe Prisma migration that preserves all existing user, niche, and authentication data.
2. **AI Bulk Ideation & Copy Engine (`packages/ai`):**
   - Implement `BulkTopicIdeator` that takes a campaign brief, niche, and keywords, and generates $N$ distinct creative angles with SEO titles, descriptions, and overlay headlines.
3. **Direct Creative Generator & Template Renderer (`packages/pin-render`):**
   - Synthesize 1000 × 1500 2:3 Pinterest designs directly from campaign briefs and generated copy, overlaying brand logos and styled typography.
4. **Backend API Endpoints (`apps/api`):**
   - Update `CampaignsController` and `CreativesController` for brief-driven campaigns and bulk generation.
   - Endpoints for `POST /campaigns/:id/generate`, `POST /creatives/bulk-select`, and `POST /creatives/bulk-schedule`.
5. **Frontend Bulk Workflow UI (`apps/web`):**
   - Update Campaign Creator to take the minimum user inputs (Destination URL, Niche, Topic Brief, Keywords, Count, Brand Style).
   - Refactor `/review` and `/creatives` into the Bulk Inventory & Curation Desk.
6. **Full Verification:**
   - Vitest integration tests validating end-to-end brief-to-pin generation and selection workflows.
   - Clean monorepo build (`pnpm build`).

---

### Subsequent Milestones Roadmap
- **M4: Scalable Worker Engine & Batch Queue** (BullMQ, Redis, async worker handling hundreds of concurrent creatives, asset upload, cost ledger).
- **M5: Pinterest Multi-Account Scheduling** (OAuth 2.0 multi-account token management, board mapping, rate-limited pin publication, error handling).
- **M6: Analytics, AdSense Attribution & Unit Economics** (Pin performance sync, GA4 outbound click tracking, AdSense revenue calculation, AI cost subtraction).

---

## 5. Summary of Differences (Old vs. New)

| Aspect | Previous Conception | Clarified Final Vision |
|---|---|---|
| **Primary Input** | Blog website URLs, RSS feeds, sitemaps | Destination URL + Topic brief + Niche + Keywords + Creative count |
| **Website Role** | Ingestion target scraped for articles | Destination target where Pinterest traffic lands |
| **Content Generation** | Summarized and extracted from blog HTML | 100% original AI ideation across multiple angles (How-To, Listicle, etc.) |
| **Article Model** | Required parent of all creatives | Completely decoupled; `articleId` is optional |
| **Batch Volume** | 1–5 pins per crawled article | 10 to 500+ pins per campaign brief |
| **Publishing Model** | Autonomous schedule from scraped queue | Explicit user curation and selection before scheduling |
| **Core Value** | Article repurposer | High-volume original creative synthesis & Pinterest automation platform |

---

## 6. Awaiting User Approval

Per the user's instructions:
> *"Do not make code changes during this clarification task."*  
> *"Create an updated product specification and impact assessment. Explicitly identify which existing M1/M2 components remain reusable and what M3 must implement."*  
> *"Stop and wait for approval before implementation."*

**Status:** Awaiting user review and approval of this updated product vision and M3 scope before proceeding with any code modifications.
