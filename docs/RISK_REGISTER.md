# PinPilot AI — Operational & Technical Risk Register

**Version:** 2.0  
**Status:** M0 Architectural Baseline  
**Risk Scoring:** Qualitative Matrix ($Severity = Probability \times Impact$)

---

## 1. Risk Evaluation Matrix

```
       ┌───────────┬───────────┬───────────┬───────────┐
       │   Low     │  Medium   │   High    │ Critical  │
┌──────┼───────────┼───────────┼───────────┼───────────┤
│ High │ R4        │ R6, R8    │ R1, R2    │           │
├──────┼───────────┼───────────┼───────────┼───────────┤
│ Med  │           │ R7, R9    │ R3, R5    │           │
├──────┼───────────┼───────────┼───────────┼───────────┤
│ Low  │           │ R10       │           │           │
└──────┴───────────┴───────────┴───────────┴───────────┘
```

---

## 2. Comprehensive Risk Register

### R1: Pinterest API Access Tier Restriction (Trial Sandbox vs Standard Access)
- **Probability:** High (Guaranteed initially for new developer apps)
- **Impact:** High (Pins created in Trial mode are sandbox-only, visible strictly to developer account)
- **Severity:** HIGH
- **Description:** Newly created Pinterest Developer applications start in "Trial" tier. Developers cannot create public, organic Pins until Pinterest approves the "Standard Access" application.
- **Mitigation Strategy:**
  1. The platform explicitly visualizes the active tier (`TRIAL_SANDBOX` vs `STANDARD_APPROVED`) on all screens.
  2. Built-in **Dry-Run Mode** runs the complete workflow (import, AI synthesis, quality gate, calendar scheduling) without calling Pinterest's live endpoints.
  3. Built-in **Export Pack** generates a ZIP archive of high-res images and a companion CSV formatted for Pinterest's native bulk scheduler.
  4. Built-in **Standard Access Application Helper** checklist providing step-by-step guidance, privacy policy templates, and demo video script to pass Pinterest review.
- **Contingency:** Operator uses the Export Pack to publish manually via Pinterest native web scheduler while awaiting approval.

---

### R2: Pinterest Account Suspension Risk from Repetitive or Spammy Pinning
- **Probability:** Medium
- **Impact:** Critical (Loss of Pinterest domain distribution and organic reach)
- **Severity:** HIGH
- **Description:** Mass-publishing repetitive images, identical titles, or flooding boards triggers automated platform spam classifiers.
- **Mitigation Strategy:**
  1. AI Content Studio synthesizes 8–15 *fundamentally different* conceptual angles per article (Listicle, How-To, Myth-Buster, etc.).
  2. 20+ diverse layout templates with randomized fonts and color palettes.
  3. Strict **Duplicate Guard**: Perceptual image hashing (`phash`) and text similarity checks block any creative that closely resembles a prior Pin for the same URL.
  4. **Smart Slot Planner** enforces a mandatory 24-hour minimum spacing buffer between Pins pointing to the exact same destination URL.
  5. Conservative account warm-up cadence (starting at 3 Pins/day).
- **Contingency:** Emergency "Pause Account" switch halts publishing immediately if warnings or suspensions occur.

---

### R3: Google AdSense Policy Violation from Deceptive Traffic or Mismatched Content
- **Probability:** Medium
- **Impact:** Critical (AdSense account demonetization or permanent ban)
- **Severity:** HIGH
- **Description:** Driving social traffic using clickbait titles that do not match the destination page violates AdSense policies against invalid traffic and misleading navigation.
- **Mitigation Strategy:**
  1. **Automated Quality Gate** includes an LLM relevance judge with a 25% weight directly comparing Pin copy with destination article body text.
  2. Hard-fail rule rejects any Pin promising content, downloads, or claims not present in the source article.
  3. The platform strictly enforces **organic content optimization**: no artificial ad-click mechanisms, no auto-reloading frames, no forced clicks.
- **Contingency:** Review queue defaults to **Manual Review (Mode A)**, requiring the operator to inspect and approve creatives before scheduling.

---

### R4: Runaway AI Compute Costs from Unbounded Batch Generation
- **Probability:** High (If large article libraries are bulk-processed without limits)
- **Impact:** Low to Medium (Unexpected API bills from OpenAI or Google Gemini)
- **Severity:** MEDIUM
- **Description:** Ingesting hundreds of articles and generating 10–15 concepts and images per article can rapidly consume API quotas and incur unexpected costs.
- **Mitigation Strategy:**
  1. Real-time cost accounting tracks exact prompt tokens, completion tokens, and image generation requests in the `CostRecord` ledger.
  2. Configurable monthly budget cap in Settings; AI synthesis halts when 90% and 100% of budget is reached.
  3. Caching: Article analysis is cached by `content_hash` so re-runs never re-spend tokens on identical text.
  4. Default concept batch size is set conservatively to 3–5 variations.
- **Contingency:** Operator can switch between OpenAI and Google Gemini in Settings to take advantage of lower pricing tiers.

---

### R5: Queue Loss or Double-Publishing During Worker Crash / Restart
- **Probability:** Medium
- **Impact:** High (Duplicate public Pins, angry followers, or missed publishing slots)
- **Severity:** HIGH
- **Description:** If a worker node crashes mid-execution after calling Pinterest but before updating the local database, restarting might cause a double-publish.
- **Mitigation Strategy:**
  1. Deterministic **idempotency keys** (`hash(account_id + board_id + creative_id + scheduled_time)`) are sent with every Pinterest API call and stored in PostgreSQL.
  2. Distributed lock in Redis prevents concurrent workers from picking up the same job.
  3. Crash Recovery Daemon: On startup, worker queries `PROCESSING` jobs older than 5 minutes, verifies external Pinterest status via idempotency check, and safely recovers state without blind retries.
- **Contingency:** Uncertain publish jobs transition to `NEEDS_ATTENTION` for human review rather than automatic retry.

---

### R6: External API Rate Limiting (Pinterest 429 & Google Quotas)
- **Probability:** High
- **Impact:** Medium (Temporary delays in publishing or analytics sync)
- **Severity:** MEDIUM
- **Description:** Exceeding Pinterest API hourly call budgets or Google Analytics request quotas triggers HTTP 429 errors.
- **Mitigation Strategy:**
  1. Worker respects `Retry-After` headers and applies exponential backoff with random jitter.
  2. Circuit Breaker automatically pauses the account after 3 consecutive 429 responses, logging an `ApiHealthEvent` and alerting the owner.
  3. Analytics sync jobs run on staggered cron schedules during off-peak hours.
- **Contingency:** Worker pauses affected account queues until the quota reset window expires.

---

### R7: Server-Side Request Forgery (SSRF) via Feed Ingestion
- **Probability:** Medium
- **Impact:** High (Internal network scanning, access to cloud metadata `169.254.169.254`)
- **Severity:** MEDIUM
- **Description:** User or imported feed supplies a URL pointing to internal VPC services or AWS/GCP metadata endpoints.
- **Mitigation Strategy:**
  1. Isolated `SSRFGuard` performs DNS pre-resolution and blocks all RFC 1918 private IPs, loopbacks, and cloud link-local IPs.
  2. Explicitly blocks protocols other than HTTP/HTTPS.
  3. Re-validates target IP on every redirect hop (max 3 hops).
- **Contingency:** Unresolvable or blocked URLs immediately fail validation with RFC 7807 error.

---

### R8: Misleading Attribution & Conflation of Analytics
- **Probability:** High
- **Impact:** Medium (Operator makes poor business decisions based on flawed data)
- **Severity:** MEDIUM
- **Description:** Treating Pinterest outbound clicks as equivalent to GA4 sessions, or claiming exact per-Pin AdSense earnings when AdSense does not provide creative-level reporting.
- **Mitigation Strategy:**
  1. Upstream Pinterest Outbound Clicks and downstream GA4 Sessions are rendered in completely separate columns.
  2. Creative-level revenue is explicitly labeled `ESTIMATED ALLOCATION` and calculated via transparent formula based on GA4 session share.
  3. Actual reported revenue is shown strictly at the verified Site and Account dimensions.
- **Contingency:** Reports clearly display data freshness timestamps and sync status.

---

### R9: Cloudflare R2 / S3 Object Storage Failure
- **Probability:** Low
- **Impact:** High (Rendered Pin images fail to load or cannot be published)
- **Severity:** MEDIUM
- **Description:** R2 outage or misconfigured bucket permissions prevent image storage or external Pinterest fetching.
- **Mitigation Strategy:**
  1. Local disk storage fallback is enabled automatically in development and staging environments.
  2. Health check endpoint `/health/ready` validates S3/R2 read/write capability on startup.
  3. Signed public URLs with cache headers ensure reliable external access by Pinterest image crawlers.
- **Contingency:** Worker holds jobs in `RETRY_WAIT` until object storage connectivity recovers.

---

### R10: PostgreSQL Connection Pool Exhaustion
- **Probability:** Low
- **Impact:** Medium (API or Worker slowdowns)
- **Severity:** LOW
- **Description:** Concurrent worker processes and web API queries saturate available PostgreSQL connections.
- **Mitigation Strategy:**
  1. Prisma connection pool limits configured conservatively (`connection_limit=20`).
  2. Fast transactional queries; long-running data crunching delegated to background workers with dedicated connection pools.
- **Contingency:** Docker Compose configuration provides adequate Postgres connection resources for self-hosted instances.
