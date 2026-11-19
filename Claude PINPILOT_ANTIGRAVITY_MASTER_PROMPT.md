# PinPilot AI — Master Build Prompt for Google Antigravity

> Paste this whole file into Antigravity (or save it in the repo root as `MASTER_PROMPT.md` and tell the agent: "Read MASTER_PROMPT.md fully and follow it").

---

## 0. ROLE

You are a principal full-stack engineer and product designer. Build **PinPilot AI**: a self-hosted, GUI-driven Pinterest content engine that turns website articles into many unique, SEO-optimised Pins, publishes them on a smart schedule through the **official Pinterest API v5**, and measures the real traffic and AdSense revenue each Pin produces.

The owner wants **~90% automation and ~10% manual control**. The owner's business: organic traffic from Pinterest (and later Facebook) to content websites monetised with AdSense. The tool must be fast to operate, reliable, and built to scale from 1 account / 1 site to many sites.

Build the best possible tool within the rules in Section 2.

---

## 1. PRODUCT GOALS

1. Add any number of websites (WordPress REST, RSS, or sitemap) and auto-import articles.
2. For each article, generate **8-15 unique Pin variations** (different hook, keyword angle, image, layout) with Pinterest-SEO titles, descriptions, alt text.
3. Score every Pin with an automated **Quality Gate**. High scorers auto-approve; borderline ones go to a human review queue; low ones are rejected/regenerated.
4. Publish on a smart, randomised, rate-limited schedule per account and per board.
5. Pull Pinterest + GA4 + AdSense data, attribute it to Pins/articles/boards, and **feed winners back** into the generator (fresh Pins for top articles, more of what works).
6. Show everything in a polished dashboard with one-click controls: pause all, pause a site, approve all, regenerate.
7. Phase 2: Facebook Page auto-posting (link posts + Reels) through the Graph API.

Success = owner adds a site once, and the tool keeps producing, approving, scheduling, publishing and reporting with minimal clicks.

---

## 2. HARD RULES (non-negotiable)

- Use **only official APIs** (Pinterest API v5, Meta Graph API, GA4 Data API, AdSense Management API, OpenAI/Gemini, WordPress REST). **No browser automation / scraping against Pinterest or Facebook UI. No account-creation bots. No CAPTCHA bypass. No proxies/IP rotation tricks.** Reason: these get accounts banned and would kill the whole tool and its API approval. Accounts are created manually by the owner and connected via OAuth.
- No fake traffic, no auto-clicking ads, no click manipulation, no misleading titles. Pin title/description must match the article.
- Never hardcode secrets. All secrets via env vars; OAuth tokens **encrypted at rest** (AES-256-GCM) and never sent to the frontend.
- Never fake a successful API call. If an integration is not configured or not approved, show a clear "Not connected / Trial access" state and use the **Dry-Run / Export fallback** (Section 7.5).
- Demo/seed data must be clearly labelled "DEMO" and never mixed with real metrics.
- Do not claim something works until a test or a live call proves it. Report test results honestly.
- Work milestone by milestone (Section 12). **Stop after each milestone, show a summary + how to run/test it, and wait for my "approved".**

---

## 3. TECH STACK

| Layer | Choice |
|---|---|
| Monorepo | pnpm workspaces + Turborepo |
| Web | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui + Recharts + TanStack Query |
| API | NestJS + TypeScript + class-validator + Swagger |
| DB | PostgreSQL + Prisma |
| Queue | Redis + BullMQ (DB is source of truth; queue is recoverable) |
| Worker | separate Node process (`apps/worker`) |
| AI text | Provider-agnostic interface; adapters for OpenAI and Gemini (switch in Settings) |
| AI images | Provider-agnostic image interface (OpenAI image API or Gemini image) |
| Pin rendering | HTML/CSS templates rendered to PNG via Playwright (headless Chromium **for rendering our own templates only**) or `satori` + `sharp` |
| Storage | Cloudflare R2 (S3 compatible); local disk fallback in dev |
| Local dev | `docker-compose` for Postgres + Redis; one command start (`pnpm dev`) |
| Auth | Single-owner login first (email + password, argon2, httpOnly session cookie); schema ready for multi-user later |

Folder structure:

```
pinpilot-ai/
  apps/web  apps/api  apps/worker
  packages/database  (Prisma schema, migrations, seed)
  packages/shared    (types, zod schemas, constants)
  packages/ai        (LLM + image provider adapters, prompts)
  packages/pin-render(templates + renderer)
  packages/integrations (pinterest, meta, ga4, adsense, wordpress)
  docs/              (architecture, ERD, API plan, runbooks)
  docker-compose.yml  .env.example  README.md
```

---

## 4. DATABASE (Prisma) — core models

User, Website, Niche, Campaign, Article, ArticleVersion (content_hash), PinterestAccount, EncryptedToken, Board, BoardMapping (niche/campaign to board), PinConcept, PinCreative (image_url, title, description, alt_text, template_id, prompt, phash, quality_score, status), Pin (creative, board, status, pinterest_pin_id, idempotency_key), ScheduledJob, PublishLog, AnalyticsDaily (pin-level), WebsiteAnalytics (GA4), PageAnalytics (landing page level), AdSenseReport, AutomationRule, AuditLog, ApiHealthEvent, FacebookPage, FacebookPost.

Requirements: foreign keys, indexes on status/scheduled_at/website_id, unique constraints (e.g. `[account_id, idempotency_key]`, `[website_id, url]`), ownership checks on every query, soft-delete for articles and pins, migrations committed.

Pin status machine: `DRAFT -> GENERATED -> NEEDS_REVIEW | AUTO_APPROVED -> APPROVED -> SCHEDULED -> PUBLISHING -> PUBLISHED | FAILED | CANCELLED | REJECTED`.

---

## 5. FEATURE SPEC

### 5.1 Website & Article Manager
- Add website by domain; connect via WordPress REST (public or app-password), RSS, or sitemap.xml.
- Scheduled scanner detects new/updated articles (content hash). Manual "import URL" too.
- Extract: title, clean body text, headings, featured image, categories/tags, publish date, word count.
- Health check: HTTP status, redirect chain, page speed hint, noindex detection; warn before pinning a broken URL.
- Per-site settings: default niche, target country (e.g. US/UK), language, UTM template (`utm_source=pinterest&utm_medium=social&utm_campaign={campaign}&utm_content={pin_id}`).

### 5.2 Niche & Campaign Manager
- Niches with audience profile, tone, keyword seeds, visual style guide (colours, fonts, mood).
- Campaign = website + niche + board mapping + daily pin budget + posting windows + approval mode.
- Because one Pinterest account is used initially: the app **maps each niche to its own boards** and warns when many unrelated niches share one account.

### 5.3 AI Content Studio (the core engine)
Pipeline per article:
1. **Analyse**: topic, search intent, audience, primary + secondary keywords, emotional hooks, seasonality.
2. **Keyword expansion**: use Pinterest API trends/keyword endpoints where available to the authorised account; otherwise LLM-based long-tail suggestions. Never scrape.
3. **Concept planner**: produce 8-15 distinct concepts (listicle hook, how-to, before/after, question, benefit-led, seasonal, comparison, checklist, myth-busting...). Each concept has its own angle so no two Pins look or read the same.
4. **Copywriter**: title (<= 100 chars, keyword near front), description (<= 500 chars, natural keywords, soft CTA, optional 2-3 hashtags), alt text, board suggestion.
5. **Visual**: choose per Pin either (a) AI background image + template text overlay, or (b) pure template design from the article's own images (only images the owner owns/licensed). 2:3 ratio (1000x1500). 20+ templates (fonts, layouts, colour palettes, per-niche styles), randomised and never repeating the same combination for the same URL.
6. **Quality Gate** (Section 6).
7. Everything editable: edit text, swap template, regenerate image, approve/reject, bulk actions.
- Prompt templates live in `packages/ai/prompts/*.md`, versioned, editable from Settings.
- Cache LLM outputs by article hash; track token + image cost per article.

### 5.4 Publishing Scheduler
- Smart slot planner: per-account daily cap (starts low and ramps up automatically, "warm-up mode": e.g. week 1 = 3/day, week 2 = 6, week 3 = 10, then owner-set cap), randomised minute offsets, posting windows in target audience timezone, spacing between pins of the same URL (min 24h in normal mode, configurable), board rotation.
- Calendar + queue views, drag to reschedule, pause/resume per account/site/campaign, cancel job, "post now".
- Worker: BullMQ, idempotency keys, exponential backoff for 5xx/429 (respect `Retry-After`), no retry for 400/401/403 validation or auth errors (mark `NEEDS_ATTENTION`).
- **Circuit breaker**: repeated 429/403/suspension signals auto-pause that account and notify the owner.
- Crash recovery: on boot, reconcile DB `SCHEDULED/PUBLISHING` jobs with the queue.

### 5.5 Automation Rules (the 90%)
- Approval modes per campaign: **Manual**, **Auto-approve if quality >= X** (default 80), **Fully auto**.
- Rules engine (simple UI, no code): e.g. "If article is new -> generate 10 pins -> auto-approve >= 80 -> schedule over next 14 days."
- **Winner loop**: weekly job finds articles/Pins with above-average outbound CTR or sessions and generates fresh variations (new angle/image, never a duplicate) for them; pauses angles that underperform.
- Daily digest (in-app, optional email) with what was published, errors, top performers.

### 5.6 Analytics & Revenue
- Pinterest: impressions, saves, pin clicks, outbound clicks per Pin/board (whatever the API exposes for the authorised account).
- GA4 Data API: sessions, engaged sessions, pageviews, country, landing page, filtered to `source = pinterest`.
- AdSense Management API: estimated earnings, page views, page RPM, by date and (where available) by site/URL channel.
- Attribution: join Pin -> landing URL (via UTM) -> GA4 -> AdSense estimate. Show per Pin / article / board / campaign / site: impressions, clicks, CTR, sessions, RPM, estimated revenue, cost (AI + hosting), **net profit**.
- Keep Pinterest clicks and GA4 sessions as separate metrics; never assume equal.
- Show data freshness timestamp and sync errors. Never fabricate numbers.

### 5.7 Facebook Module (Phase 2, same architecture)
- Meta Graph API, Pages only: link posts with AI captions, scheduled posts, Reels upload (video upload + publish flow).
- Reuse the Content Studio, scheduler, queue and analytics. Separate adapters, same status machine.
- Requires Meta App Review (`pages_manage_posts`, `pages_read_engagement`, etc.). Build with a dry-run mode until approved.

### 5.8 Settings
Integrations (Pinterest, Google, Meta, OpenAI/Gemini, R2), encryption key status, timezone, default daily caps, warm-up mode, rate-limit config, prompt editor, template manager, cost budget alerts, backup/export.

---

## 6. QUALITY GATE (automatic scoring 0-100)

Checks: title-article relevance (LLM judge), keyword in first 40 chars of title, description length/quality, no clickbait or false claims, spelling/grammar, text legibility on image (contrast, size), image ratio/resolution, **duplicate detection** (perceptual hash of images + text similarity against all previous Pins of the same URL and account), destination URL returns 200 and is not noindex, UTM present, policy checklist (no prohibited content).

Output: score + reasons. Thresholds are configurable per campaign. Anything below threshold is regenerated automatically up to 2 times, then sent to review.

---

## 7. INTEGRATIONS — implementation notes

### 7.1 Pinterest API v5
- OAuth 2.0 authorization code flow, state + PKCE-style validation, redirect URI check.
- Scopes (minimum): `boards:read`, `boards:write`, `pins:read`, `pins:write`, `user_accounts:read` (+ analytics scope if required for the metrics endpoints; check current docs).
- Encrypt tokens; auto-refresh before expiry; on refresh failure -> status `RECONNECT_REQUIRED` + alert.
- Endpoints: user account, list/create boards, create Pin (image via URL or base64 as the docs require), pin analytics.
- Always read the **current official docs** before coding each endpoint; do not rely on memory.
- Integration health page: token status, scopes, access tier (Trial/Standard), last success, last error, rate-limit headers.

### 7.2 Google
- OAuth for GA4 Data API and AdSense Management API (read-only scopes). Property/account pickers in UI.

### 7.3 WordPress
- REST `/wp-json/wp/v2/posts` import; optional app-password for private sites.

### 7.4 AI providers
- Interface `generateText()`, `generateJson(schema)`, `generateImage()`; retry + timeout + cost logging; JSON outputs validated with zod.

### 7.5 Dry-Run / Export fallback (important)
Pinterest Trial access cannot publish public Pins. Until Standard access is approved:
- Global **Dry-Run mode**: the full pipeline runs, Pins reach `SCHEDULED`, but the worker does not call Pinterest; it marks them `DRY_RUN_READY`.
- **Export pack**: download a ZIP of images + a CSV (title, description, link, board, publish time) for Pinterest's native bulk upload/scheduler.
- A built-in **Standard Access Application Helper**: checklist + the exact flow to screen-record for the demo video, privacy policy page template, and terms page template served from the app.

---

## 8. UI / UX

Premium modern SaaS dashboard: white/light-gray surfaces, dark-navy text, one blue accent, dark mode toggle, collapsible sidebar, command palette (Ctrl+K), keyboard shortcuts for review (A approve, R reject, E edit), skeleton loaders, empty/error states, toasts, responsive.

Pages: Overview, Websites, Articles, Niches & Campaigns, Pinterest Accounts & Boards, Content Studio, Review Queue (card grid with big Pin preview, score, reasons, bulk approve), Pin Library, Calendar, Publishing Queue & Logs, Analytics, Revenue & Profit, Automation Rules, Facebook (Phase 2), Integration Health, Settings.

Overview shows: today's published/scheduled, review queue count, failed jobs, 7/30-day clicks, sessions, estimated revenue, cost, net profit, top 10 Pins, account safety status (green/yellow/red).

---

## 9. SECURITY & RELIABILITY

argon2 password hashing, httpOnly + SameSite cookies, CSRF protection, rate limiting on the API, zod/class-validator on all inputs, SSRF protection when fetching article URLs (block private IP ranges), encrypted tokens with key rotation support, audit log for sensitive actions, structured logging (pino), Sentry-ready hook, nightly DB backup script, health endpoints for api/worker/redis/db, graceful shutdown.

---

## 10. TESTING

Unit tests (quality gate, scheduler slot planner, encryption, dedupe), integration tests for the API with a test DB, Pinterest/Google/Meta clients tested with **mocked HTTP**, plus a separate documented **live verification checklist** the owner runs with real credentials. E2E happy path with Playwright on the dashboard. CI script: `pnpm lint && pnpm test`.

---

## 11. ENV (`.env.example` must include, without real values)

`DATABASE_URL, REDIS_URL, APP_URL, SESSION_SECRET, TOKEN_ENCRYPTION_KEY, PINTEREST_APP_ID, PINTEREST_APP_SECRET, PINTEREST_REDIRECT_URI, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, META_APP_ID, META_APP_SECRET, OPENAI_API_KEY, GEMINI_API_KEY, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL, DRY_RUN_DEFAULT=true`

---

## 12. MILESTONES (stop and wait for approval after each)

**M0 — Planning (no feature code):** architecture doc, ERD, folder structure, API endpoint plan, security checklist, risk list, final milestone plan. Ask me any blocking questions.

**M1 — Foundation + full UI shell:** monorepo, docker-compose, auth, design system, all pages with working navigation and clearly-labelled DEMO data.
*Accept:* `pnpm dev` runs everything; login works; every page renders with loading/empty/error states.

**M2 — Database + core API:** Prisma models/migrations, CRUD for websites/niches/campaigns/articles/boards, pagination/filter/search, ownership checks, Swagger.
*Accept:* tests pass; ERD matches schema.

**M3 — Website & article ingestion:** WordPress/RSS/sitemap importer, scanner job, content extraction, URL health checks, SSRF guard.
*Accept:* a real site imports and new posts are detected.

**M4 — Pinterest OAuth + boards + Create Pin + health page + Dry-Run/Export mode.**
*Accept:* real OAuth connect, boards listed, Trial-mode test Pin created (visible only to owner), tokens encrypted, errors handled. Report exactly what was verified live.

**M5 — AI Content Studio + Pin renderer + Quality Gate:** full pipeline from article to 10 unique reviewed-ready Pins; images in R2; duplicate detection.
*Accept:* 10 Pins from one article look and read clearly different; gate scores explained.

**M6 — Scheduler & worker:** smart slots, warm-up mode, queue, retries, idempotency, circuit breaker, pause/cancel, crash recovery, worker health page.
*Accept:* kill the worker mid-run and no job is lost or duplicated.

**M7 — Automation rules + review UX polish:** approval modes, rules engine, bulk review, daily digest.
*Accept:* new article -> scheduled Pins with zero clicks in full-auto mode.

**M8 — Analytics, AdSense, attribution, profit dashboard, winner loop.**
*Accept:* real GA4/AdSense data shown with freshness; Pinterest and GA4 metrics kept separate.

**M9 — Hardening & release:** full test suite, security audit, backups, deployment guide (VPS or Railway/Render + Neon/Supabase + Upstash/Redis + R2), runbook, owner's user guide.

**M10 — Facebook Page module (posts + Reels), same pipeline.**

---

## 13. OUTPUT EXPECTATIONS FOR EVERY MILESTONE

1. What was built (short).
2. Exact commands to run and test it.
3. Test results (real output, including failures).
4. Known limitations and what is not verified live.
5. The next milestone and any decisions needed from me.

Begin with **M0** now. Do not write feature code until I approve M0.
