# PinPilot AI — REST API Endpoints Specification

**Version:** 2.0  
**Status:** Verified Live API Specification (M1–M8)  
**Base URL:** `/api/v1`  
**Authentication Scheme:** Secure Session Cookie (`pinpilot_session`, HTTP-Only, SameSite=Lax, Secure)  
**Error Standard:** RFC 7807 Problem Details (`application/problem+json`)

---

## 1. Global Request & Response Formats

### Standard Paginated Collection Envelope
```json
{
  "data": [ ... ],
  "meta": {
    "page": 1,
    "limit": 20,
    "totalItems": 154,
    "totalPages": 8,
    "hasNextPage": true,
    "hasPrevPage": false
  }
}
```

### Standard Error Response (RFC 7807)
```json
{
  "type": "https://pinpilot.internal/errors/VALIDATION_FAILED",
  "title": "Unprocessable Entity",
  "status": 422,
  "detail": "The destination URL failed SSRF security pre-flight checks.",
  "instance": "/api/v1/websites/7b3e9a4f/import-url",
  "invalidParams": [
    {
      "field": "url",
      "reason": "Resolves to private link-local address 169.254.169.254"
    }
  ],
  "timestamp": "2026-11-19T16:00:00.000Z"
}
```

---

## 2. Authentication & Session Operations

### `POST /auth/login`
- **Description:** Authenticates the operator using Argon2id password verification and establishes an HTTP-only session cookie.
- **Request Body:**
  ```json
  {
    "email": "owner@pinpilot.local",
    "password": "OwnerSecret2026!"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "user": {
      "id": "c1f7a0b3-d2e4-4a5f-8c1d-6e8a9b0c1d2e",
      "email": "owner@pinpilot.local",
      "fullName": "System Owner",
      "role": "OWNER"
    }
  }
  ```
- **Cookies Set:** `pinpilot_session=<JWT_OR_SECURE_TOKEN>; HttpOnly; Secure; SameSite=Lax; Path=/`

### `POST /auth/logout`
- **Description:** Invalidates the current session and clears the session cookie.
- **Response (200 OK):**
  ```json
  { "success": true, "message": "Session terminated successfully." }
  ```

### `GET /auth/me`
- **Description:** Returns the currently authenticated user profile and capability flags.
- **Response (200 OK):**
  ```json
  {
    "user": {
      "id": "c1f7a0b3-d2e4-4a5f-8c1d-6e8a9b0c1d2e",
      "email": "owner@pinpilot.local",
      "fullName": "System Owner",
      "role": "OWNER"
    }
  }
  ```

---

## 3. Website & Ingestion Endpoints

### `GET /websites`
- **Description:** Lists all configured websites with sync statuses and article counters.
- **Query Params:** `page`, `limit`, `search`, `platform`, `isActive`
- **Response (200 OK):** Paginated array of Website objects.

### `POST /websites`
- **Description:** Registers a new website for article discovery.
- **Request Body:**
  ```json
  {
    "name": "Culinary Explorer",
    "domain": "culinaryexplorer.com",
    "baseUrl": "https://culinaryexplorer.com",
    "platform": "WORDPRESS",
    "rssUrl": "https://culinaryexplorer.com/feed/",
    "sitemapUrl": "https://culinaryexplorer.com/post-sitemap.xml",
    "wpRestUrl": "https://culinaryexplorer.com/wp-json/wp/v2",
    "defaultLanguage": "en",
    "targetCountry": "US",
    "timezone": "America/New_York",
    "importFrequencyMin": 60
  }
  ```
- **Response (201 Created):** Created Website object.

### `GET /websites/:id` | `PATCH /websites/:id` | `DELETE /websites/:id`
- **Description:** Standard CRUD operations. Soft-deletes associated articles and pauses dependent campaigns on DELETE.

### `POST /websites/:id/sync`
- **Description:** Triggers an immediate asynchronous background sync of the website's RSS, WordPress REST, or Sitemap.
- **Response (202 Accepted):**
  ```json
  {
    "syncJobId": "sync_c1f7a0b3_1700000000",
    "status": "QUEUED",
    "message": "Discovery scan queued in background worker."
  }
  ```

### `POST /websites/:id/import-url`
- **Description:** Fetches, validates, and imports an individual article URL with strict SSRF guarding.
- **Request Body:**
  ```json
  {
    "url": "https://culinaryexplorer.com/recipes/rustic-sourdough-bread"
  }
  ```
- **Response (201 Created):** Extracted Article object with computed `content_hash`.

---

## 4. Niches & Campaign Management

### `GET /niches` | `POST /niches` | `PATCH /niches/:id` | `DELETE /niches/:id`
- **Description:** Manages audience personas, seed keywords, visual mood guides, and excluded topics.

### `GET /campaigns` | `POST /campaigns` | `PATCH /campaigns/:id` | `DELETE /campaigns/:id`
- **Description:** Links Website, Niche, Board Mappings, Approval Mode, and Daily Caps.
- **Request Body (`POST /campaigns`):**
  ```json
  {
    "name": "Baking - Artisan Breads",
    "websiteId": "web_uuid",
    "nicheId": "niche_uuid",
    "approvalMode": "MANUAL_REVIEW",
    "qualityThreshold": 80,
    "dailyPinCap": 5,
    "creativeCount": 5,
    "utmTemplate": "utm_source=pinterest&utm_medium=organic&utm_campaign={campaign_slug}&utm_content={creative_id}",
    "boardMappings": [
      { "boardId": "board_uuid", "isDefault": true }
    ]
  }
  ```

### `POST /campaigns/:id/pause` | `POST /campaigns/:id/resume`
- **Description:** Instant operator controls to halt or resume campaign generation and publishing without altering existing queued items.

---

## 5. Article & Content Studio Operations

### `GET /articles`
- **Description:** Paginated articles with filters for `websiteId`, `healthStatus`, `hasCreatives`, `search`.

### `GET /articles/:id`
- **Description:** Full article details, including clean text, extracted headings, image links, versions, and existing analyses.

### `POST /articles/:id/analyze`
- **Description:** Invokes LLM provider abstraction to extract semantic angles, pain points, and keywords.
- **Request Body:**
  ```json
  {
    "provider": "openai",
    "model": "gpt-4o",
    "forceFresh": false
  }
  ```
- **Response (200 OK):** ArticleAnalysis structured schema.

---

## 6. Creatives, Quality Gate & Review Queue

### `GET /creatives`
- **Description:** Review queue and creative library listing.
- **Query Params:** `status`, `campaignId`, `minScore`, `maxScore`, `page`, `limit`

### `POST /creatives/generate`
- **Description:** Enqueues background worker job to generate concepts, synthesize copy, render template images, and execute quality evaluation.
- **Request Body:**
  ```json
  {
    "articleId": "article_uuid",
    "campaignId": "campaign_uuid",
    "count": 5,
    "conceptStyle": "DIVERSE"
  }
  ```
- **Response (202 Accepted):** Job reference with tracking status.

### `POST /creatives/:id/approve`
- **Description:** Operator approves creative. Moves status from `NEEDS_REVIEW` to `APPROVED`.
- **Shortcut:** `A`

### `POST /creatives/:id/reject`
- **Description:** Operator rejects creative with an optional feedback note. Moves status to `REJECTED`.
- **Shortcut:** `R`

### `POST /creatives/:id/regenerate`
- **Description:** Triggers re-synthesis of image or copy while retaining or rotating the concept angle.

### `POST /creatives/bulk-action`
- **Description:** Performs bulk `APPROVE`, `REJECT`, or `DELETE` on an array of creative IDs.

---

## 7. Pinterest API Integration Endpoints

### `GET /integrations/pinterest/connect`
- **Description:** Generates a cryptographically random `state` and PKCE challenge, storing them in the session, and returns the official Pinterest OAuth 2.0 authorization URL.
- **Response (200 OK):**
  ```json
  {
    "authorizationUrl": "https://www.pinterest.com/oauth/?client_id=1498123&redirect_uri=http%3A%2F%2Flocalhost%3A4000%2Fapi%2Fv1%2Fintegrations%2Fpinterest%2Fcallback&response_type=code&scope=boards%3Aread%2Cboards%3Awrite%2Cpins%3Aread%2Cpins%3Awrite%2Cuser_accounts%3Aread&state=e8f9a2b1c4..."
  }
  ```

### `GET /integrations/pinterest/callback`
- **Description:** Receives the OAuth authorization code, verifies `state`, exchanges for tokens server-side, encrypts tokens with AES-256-GCM, stores credentials, and redirects operator back to the web dashboard.

### `GET /integrations/pinterest/status`
- **Description:** Returns non-secret connection telemetry: connected username, access tier (`TRIAL_SANDBOX` vs `STANDARD_APPROVED`), granted scopes, rate-limit consumption, and circuit breaker status.

### `POST /integrations/pinterest/sync-boards`
- **Description:** Queries official `/v5/boards` endpoint and synchronizes external board IDs into the local database.

---

## 8. Publishing Scheduler & Queue Operations

### `GET /publishing/calendar`
- **Description:** Calendar view of scheduled, published, and dry-run ready Pins across days/weeks.
- **Query Params:** `startDate`, `endDate`, `accountId`, `campaignId`

### `GET /publishing/queue`
- **Description:** Live execution queue showing upcoming jobs, worker leases, and retry wait timers.

### `POST /publishing/schedule`
- **Description:** Assigns an approved Creative to a calendar slot and enqueues the persistent BullMQ job.

### `POST /publishing/:id/publish-now`
- **Description:** Bypasses scheduled time to execute an immediate publish attempt through the worker.

### `GET /publishing/status` | `POST /publishing/pause-all` | `POST /publishing/resume-all`
- **Description:** Reads or toggles the Redis-backed global pause switch synced across both API and Worker processes.

### `GET /automation-rules` | `POST /automation-rules` | `POST /automation-rules/:id/toggle` | `POST /automation-rules/:id/run` | `DELETE /automation-rules/:id`
- **Description:** Full automation rule management and manual rule evaluation against campaign creative quality scores.

### `POST /publishing/export-pack`
- **Description:** Generates a downloadable ZIP containing high-resolution rendered PNGs and a matching Pinterest bulk-upload CSV for manual or trial-mode scheduling.

---

## 9. Analytics, Attribution & Revenue Endpoints

### `GET /analytics/overview`
- **Description:** Aggregated KPIs: 7/30-day impressions, saves, outbound clicks, GA4 sessions, estimated AdSense revenue, total AI compute cost, and estimated net profit.

### `GET /analytics/pinterest`
- **Description:** Pin-level and board-level performance metrics from Pinterest API v5.

### `GET /analytics/website`
- **Description:** GA4 organic traffic filtered to `source=pinterest` with landing page dimensions.

### `GET /analytics/adsense`
- **Description:** AdSense account and site-level earnings, pageviews, and RPM.

### `GET /analytics/profit`
- **Description:** Net economics breakdown: `Reported/Allocated Revenue - Recorded Costs = Net Margin`.

### `POST /analytics/sync`
- **Description:** Triggers background sync across Pinterest Analytics, GA4 Data API, and AdSense API.

---

## 10. Operations, Audit & Health Endpoints

### `GET /health`
- **Description:** Liveness probe checking API process health.
- **Response (200 OK):** `{ "status": "ok", "uptime": 14205 }`

### `GET /health/ready`
- **Description:** Readiness probe validating PostgreSQL connection, Redis connection, and S3/R2 storage connectivity.

### `GET /integration-health`
- **Description:** Diagnostic panel for all external integrations (Pinterest, Google, AI Providers) displaying token validity, rate-limit headers, and error logs.

### `GET /activity-logs`
- **Description:** Paginated security and operational audit trail.
