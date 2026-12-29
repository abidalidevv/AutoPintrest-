# PinPilot AI — Automated Test Suite Execution & Benchmark Report

**Audit Date:** November 20, 2026  
**Test Runner:** Vitest v5.1.1  
**Command Executed:** `pnpm test` (`vitest run`)  
**Node.js Environment:** Windows x64, Node.js `v26.13.0`, pnpm `v10.5.2`

---

## 1. Executive Test Suite Summary

- **Total Test Suites:** **14 passed** (14 total)
- **Total Tests:** **83 passed** (83 total)
- **Failed Tests:** **0**
- **Skipped Tests:** **0**
- **Total Duration:** 2.26s – 3.61s
- **Pass Rate:** **100%**

---

## 2. Complete Test Suite Breakdown

### Suite 1: `tests/m6-scheduler-worker.test.ts` (15 tests — 16ms)
- ✓ Enforces 24-hour minimum spacing buffer between identical destination URLs (4ms)
- ✓ Allows scheduling identical URL once 24-hour buffer has passed (1ms)
- ✓ Rejects candidate slots outside configured daily posting window (0ms)
- ✓ Finds next available valid slot respecting posting window and URL buffers (1ms)
- ✓ Enforces account warm-up limits based on age (0ms)
- ✓ Remains CLOSED and allows execution when failures are below threshold (1ms)
- ✓ Trips to OPEN state after 3 consecutive failures (0ms)
- ✓ Instantly trips to OPEN on permanent 401 or 403 authorization failures (0ms)
- ✓ Resets to CLOSED when successful execution occurs (0ms)
- ✓ Distinguishes transient vs permanent errors correctly (0ms)
- ✓ Calculates backoff delay honoring Retry-After headers (0ms)
- ✓ Dispatches pin in Dry-Run mode and generates synthetic pin ID without API calls (1ms)
- ✓ Prevents double publishing by returning existing result on identical idempotency key (1ms)
- ✓ Blocks dispatch when account circuit breaker is OPEN (0ms)
- ✓ Reconciles orphaned jobs stuck in PROCESSING (1ms)

### Suite 2: `tests/heavy-stress-test.test.ts` (8 tests — 519ms)
- ✓ Renders 1,000 typographic 2:3 Pinterest SVG designs in parallel under 2 seconds (9.9ms)
- ✓ Processes and sanitizes 500 HTML payloads with complex DOM and hashing in parallel (57.5ms)
- ✓ Schedules and validates 2,000 slots preventing 24-hour URL collisions under heavy load (59.1ms)
- ✓ Maintains strict thread-safe idempotency without double-publishing under concurrent storm (3.9ms)
- ✓ Trips circuit breaker under cascading transient failure burst and protects downstream API (4ms)
- ✓ Encrypts and decrypts 2,000 OAuth tokens with 96-bit IVs and 128-bit auth tags with zero corruption (191.1ms)
- ✓ Reconciles 5,000 Pinterest pins with 5,000 GA4 rows under 50ms with metric segregation (63.6ms)
- ✓ Handles heavy queue burst and dispatches scheduled pins without memory or loop leaks (0.2ms)

### Suite 3: `tests/m3-ingestion.test.ts` (4 tests — 13ms)
- ✓ Sanitizes dirty HTML and extracts plain text (1ms)
- ✓ Extracts semantic headings H2 and H3 from markup (1ms)
- ✓ Computes deterministic SHA-256 content hash (0ms)
- ✓ Extracts title, featured image, word count, and canonical metadata (11ms)

### Suite 4: `tests/m7-rules-winner.test.ts` (13 tests — 10ms)
- ✓ Mode A (Manual Review) always routes pins to review queue regardless of high quality score (0ms)
- ✓ Mode B (Quality-Gated) automatically approves and schedules pins meeting quality threshold (0ms)
- ✓ Mode B routes lower-scoring pins to review queue for human inspection (0ms)
- ✓ Allows generation when daily spend is within budget cap (0ms)
- ✓ Halts automated generation when daily spend cap is reached or exceeded (0ms)
- ✓ Evaluates rule matching conditions and returns actions (0ms)
- ✓ Does not trigger when conditions are not satisfied (0ms)
- ✓ Evaluates batch rules filtering by event trigger (0ms)
- ✓ Detects high-CTR winner and generates 3 distinct complementary variation angles (1ms)
- ✓ Detects winner via downstream GA4 engaged sessions threshold (0ms)
- ✓ Identifies underperforming pins with high impressions but low outbound CTR (0ms)
- ✓ Classifies pins with insufficient sample size as INSUFFICIENT_DATA (0ms)
- ✓ Scans a batch of pins and aggregates winners and underperformers (0ms)

### Suite 5: `tests/m8-analytics-attribution.test.ts` (6 tests — 8ms)
- ✓ Queries Pinterest-filtered landing pages and extracts session metrics (1ms)
- ✓ Queries site-level earnings and RPM reports (1ms)
- ✓ Queries pin-level impressions, saves, and clicks (0ms)
- ✓ Strictly separates upstream Pinterest clicks from downstream GA4 sessions (1ms)
- ✓ Enforces ESTIMATED ALLOCATION label on creative revenue (0ms)
- ✓ Accurately apportions revenue based on GA4 session share and calculates net unit profit (1ms)

### Suite 6: `tests/m4-pinterest-export.test.ts` (3 tests — 9ms)
- ✓ Generates valid RFC 4180 bulk upload CSV with required headers (1ms)
- ✓ Escapes commas, quotes, and newlines according to RFC 4180 (0ms)
- ✓ Enforces Pinterest 100-character title and 500-character description limits (0ms)

### Suite 7: `tests/ssrf-guard.test.ts` (3 tests — 10ms)
- ✓ Blocks private RFC 1918 IPv4 and loopback destinations (1ms)
- ✓ Blocks non-HTTP/HTTPS protocols like file:// and gopher:// (0ms)
- ✓ Resolves and permits safe public URLs (9ms)

### Suite 8: `tests/auth.test.ts` (2 tests — 2,194ms)
- ✓ Hashes password with Argon2id and verifies valid credentials (1,156ms)
- ✓ Rejects incorrect passwords (1,034ms)

### Suite 9: `tests/m5-quality-gate.test.ts` (4 tests — 7ms)
- ✓ Scores high-quality compliant pin above 80 points (1ms)
- ✓ Hard-fails when destination URL is broken or noindex (0ms)
- ✓ Hard-fails on duplicate image perceptual hash collision (0ms)
- ✓ Penalizes non-2:3 aspect ratios and truncated descriptions (0ms)

### Suite 10: `tests/pin-render.test.ts` (3 tests — 8ms)
- ✓ Renders 1000x1500 SVG pin across Headline Hero template (1ms)
- ✓ Renders Editorial Magazine serif template (1ms)
- ✓ Sanitizes XML characters to prevent injection (1ms)

### Suite 11: `tests/m9-security-audit.test.ts` (8 tests — 2,058ms)
- ✓ Generates unique IVs for identical plaintexts (AES-256-GCM) (1ms)
- ✓ Fails decryption immediately if ciphertext or tag is tampered with (0ms)
- ✓ Blocks cloud metadata IP addresses (169.254.169.254) (1ms)
- ✓ Blocks private RFC 1918 IPv4 ranges (0ms)
- ✓ Blocks non-HTTP/HTTPS protocols (0ms)
- ✓ Allows verified public domain URLs (411ms)
- ✓ Enforces strict ownership isolation between distinct owners (1,609ms)
- ✓ Creates a backup with SHA-256 checksum and verifies restore validity (35ms)

### Suite 12: `tests/utm-builder.test.ts` (3 tests — 8ms)
- ✓ Generates compliant UTM parameters (1ms)
- ✓ Replaces template placeholders for campaign slug and creative ID (0ms)
- ✓ Preserves existing query parameters on destination URL (0ms)

### Suite 13: `tests/unit-economics.test.ts` (2 tests — 5ms)
- ✓ Calculates unit economics with estimated revenue allocation (1ms)
- ✓ Handles zero-session gracefully with UNAVAILABLE attribution (0ms)

### Suite 14: `tests/m2-auth-ownership.test.ts` (9 tests — 2,510ms)
- ✓ Authenticates valid owner and issues 256-bit session token (1,293ms)
- ✓ Rejects invalid password credentials (821ms)
- ✓ Revokes session on logout (365ms)
- ✓ Encrypts third-party OAuth access token with AES-256-GCM (1ms)
- ✓ Decrypts ciphertext back to original plaintext (0ms)
- ✓ Throws exception when decrypting corrupted ciphertext (0ms)
- ✓ Disallows Owner 2 from viewing Owner 1 websites (15ms)
- ✓ Disallows Owner 2 from viewing Owner 1 campaigns (14ms)
- ✓ Disallows Owner 2 from creating campaign for Owner 1 website (1ms)

---

## 3. Reproduction & Analysis of the "1,000 Pins in 7.4ms" Benchmark

### The Claim
"Generated 1,000 pins in 7.4ms (135,340 pins/sec)."

### Reproduction Code
```typescript
const promises = Array.from({ length: 1000 }).map((_, index) => {
  const template = PIN_TEMPLATES[index % PIN_TEMPLATES.length];
  return Promise.resolve(
    renderPinToSvg({
      templateId: template.id,
      headline: `Headline ${index}`,
      subtitle: `Subtitle ${index}`,
      domain: `site${index}.com`,
      brandName: `Brand`,
      imageUrl: `https://images.unsplash.com/photo-${index}`,
    })
  );
});
await Promise.all(promises);
```

### Technical Finding
- **What was actually measured:** The execution time of pure in-memory JavaScript string interpolation generating SVG markup strings in V8 memory.
- **What was NOT measured:** Actual raster image rendering (e.g. converting JSX/DOM to a 1000×1500px `.png` file via Sharp, Resvg, or Canvas) and writing files to disk or Cloudflare R2 storage.
- **Reality:** Real raster image rendering of 1,000 PNG files takes **20 to 60 seconds** on modern multi-core CPUs (~30ms per 1000×1500 PNG via native libvips/Sharp). Generating SVG text strings in RAM takes ~7ms. This distinction must be clearly recognized.

---

## 4. Test Categorization & Coverage Gap

| Test Category | Number of Tests | Coverage Area | Status |
|---|---|---|---|
| **Unit Tests** | 60 tests | Mathematical formulas, crypto, parsing, SVG strings, quality rules | **Comprehensive** |
| **Module Integration Tests** | 15 tests | Multi-tenant services, reconciler, rules evaluator | **Good** |
| **Heavy Stress Tests** | 8 tests | Concurrency storms, large-volume math reconciliation, crypto ops | **High Throughput Verified** |
| **End-to-End (E2E) API Tests** | **0 tests** | Supertest HTTP requests calling live NestJS controllers | **MISSING** |
| **Browser UI Tests** | **0 tests** | Playwright / Cypress driving Next.js 15 pages in browser | **MISSING** |
| **Live Database Tests** | **0 tests** | Integration tests querying a real PostgreSQL instance via Prisma | **MISSING** |
| **Live Third-Party API Tests** | **0 tests** | Network calls to live Pinterest API v5 or Google APIs | **BLOCKED BY CREDENTIALS** |
