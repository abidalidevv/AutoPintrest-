# PinPilot AI — Database Schema & Entity Relationship Diagram (ERD)

**Version:** 2.0  
**Status:** M0 Architectural Baseline  
**ORM:** Prisma 5.x / 6.x  
**Database Engine:** PostgreSQL 16+  
**Design Standards:** UUIDv4 Primary Keys, UTC Timestamps, Soft Deletes, Strict Cascades, Compound Indexes for Query Acceleration.

---

## 1. Visual Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o{ Website : "owns"
    User ||--o{ Niche : "owns"
    User ||--o{ Campaign : "owns"
    User ||--o{ PinterestAccount : "connects"
    User ||--o{ AuditLog : "initiates"

    Website ||--o{ WebsiteCredential : "has"
    Website ||--o{ WebsiteSync : "logs"
    Website ||--o{ Article : "contains"
    Website ||--o{ Campaign : "target_of"
    Website ||--o{ WebsiteAnalyticsDaily : "tracks"
    Website ||--o{ PageAnalyticsDaily : "tracks"
    Website ||--o{ AdSenseReport : "yields"

    Niche ||--o{ Campaign : "defines"
    Niche ||--o{ BoardMapping : "maps_to"

    PinterestAccount ||--|| EncryptedToken : "secured_by"
    PinterestAccount ||--o{ Board : "owns"
    PinterestAccount ||--o{ Pin : "publishes_to"
    PinterestAccount ||--o{ ApiHealthEvent : "records"

    Board ||--o{ BoardMapping : "mapped_in"
    Board ||--o{ Pin : "contains"
    Board ||--o{ PinterestAnalyticsDaily : "aggregates"

    Campaign ||--o{ BoardMapping : "targets"
    Campaign ||--o{ PinCreative : "organizes"
    Campaign ||--o{ AutomationRule : "governed_by"

    Article ||--o{ ArticleVersion : "history"
    Article ||--o{ ArticleAnalysis : "analyzed_in"
    Article ||--o{ PinCreative : "source_for"
    Article ||--o{ CostRecord : "incurs"

    ArticleAnalysis ||--o{ PinConcept : "produces"
    PinConcept ||--o{ PinCreative : "shapes"

    PinCreative ||--o{ QualityCheck : "scored_by"
    PinCreative ||--o{ MediaAsset : "uses"
    PinCreative ||--o{ Pin : "deployed_as"

    Pin ||--o{ ScheduledJob : "queued_as"
    Pin ||--o{ PublishLog : "logs"
    Pin ||--o{ PinterestAnalyticsDaily : "measures"

    ScheduledJob ||--o{ JobAttempt : "attempts"

    AutomationRule ||--o{ AutomationRun : "triggers"
```

---

## 2. Relational Entity Specifications

### Core Account & Ownership Layer
- **`User`**: Owner account. Single-user initially, structured with role flags and organization fields for seamless multi-tenant scaling.
- **`AuditLog`**: Tamper-evident ledger capturing all security-sensitive operations (logins, OAuth credential updates, token decryptions, campaign pauses, and bulk approvals).

### Content Ingestion Layer
- **`Website`**: Configured digital properties (WordPress, RSS, Sitemaps) with language, target country, import frequency, and default niche assignments.
- **`WebsiteCredential`**: Secure storage for WordPress REST API application passwords or custom headers.
- **`WebsiteSync`**: Historical log of automated and manual feed scans, recording new vs. updated articles detected.
- **`Article`**: Canonical representation of web articles, containing raw body text, cleaned excerpt, word count, publication dates, and canonical URL.
- **`ArticleVersion`**: Content-hash snapshots capturing historical modifications to detect republished or edited articles.

### Strategy, Taxonomy & Campaigns
- **`Niche`**: Audience personas, brand voice, visual aesthetics, excluded topics, and keyword seeds.
- **`Campaign`**: Operational vehicle tying a Website, Niche, Board Mappings, Daily Caps, Approval Modes (A: Manual, B: Quality-Gated, C: Full-Auto), and UTM templates.
- **`BoardMapping`**: Explicit routing logic connecting campaign niches to relevant authorized Pinterest boards.

### Pinterest Integration Layer
- **`PinterestAccount`**: Authorized Pinterest user profile, display name, access tier (`TRIAL_SANDBOX`, `STANDARD_APPROVED`), and connection health status.
- **`EncryptedToken`**: High-security token vault storing AES-256-GCM encrypted access and refresh tokens with initialization vectors, authentication tags, and key version identifiers.
- **`Board`**: Pinterest board metadata (external ID, name, description, privacy status, Pin counts).
- **`ApiHealthEvent`**: Telemetry log tracking external API HTTP status codes, rate limits, and circuit breaker activations.

### AI Studio & Creative Assets
- **`ArticleAnalysis`**: Structured semantic intelligence extracted from the article (search intent, key arguments, emotional hooks, audience profile).
- **`PinConcept`**: 3 to 15 diverse conceptual angles (Listicle, How-To, Checklist, Myth-busting, Comparison) derived from the analysis.
- **`PinCreative`**: Visual and textual asset containing the title, description, alt text, target board, template ID, rendered image URL, destination URL, and status.
- **`MediaAsset`**: Metadata for rendered PNGs and background images, including width, height, mime type, S3/R2 storage key, SHA-256 checksum, and perceptual hash (`phash`).
- **`QualityCheck`**: Granular 0–100 score breakdown across 7 dimensions, hard-fail logs, and LLM explanation strings.

### Scheduling, Worker & Publishing Layer
- **`Pin`**: Executable publication instance linking a Creative to a specific Pinterest Board and Account.
- **`ScheduledJob`**: Queue delivery record managing target execution time, BullMQ job IDs, worker lease locks, and status.
- **`JobAttempt`**: Execution audit recording each HTTP attempt, response payloads, latency, and transient retry counts.
- **`PublishLog`**: Permanent record of successful Pinterest Pin creation, storing external Pin ID and URL.

### Performance, Analytics & Accounting Layer
- **`PinterestAnalyticsDaily`**: Upstream Pin-level metrics directly from Pinterest API (Impressions, Saves, Pin Clicks, Outbound Clicks).
- **`WebsiteAnalyticsDaily`**: Downstream website metrics directly from GA4 Data API (Sessions, Engaged Sessions, Pageviews).
- **`PageAnalyticsDaily`**: Path-level GA4 landing page metrics to cross-verify traffic from organic Pinterest campaigns.
- **`AdSenseReport`**: Verified revenue figures from AdSense Management API at account, site, and URL-channel levels.
- **`CostRecord`**: Exact micro-cost ledger recording token usage (prompt + completion) and image rendering costs per article and creative.

### Automation Layer
- **`AutomationRule`**: Declarative trigger-condition-action definitions (e.g., "When article imported -> analyze -> generate 5 concepts -> run quality gate").
- **`AutomationRun`**: Execution audit for rule runs, logging inputs, decisions, and execution duration.

---

## 3. Production Prisma Schema Specification

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

// ---------------------------------------------------------
// ENUMS
// ---------------------------------------------------------

enum UserRole {
  OWNER
  ADMIN
  EDITOR
}

enum PlatformType {
  WORDPRESS
  RSS_ATOM
  SITEMAP
  CUSTOM_MANUAL
}

enum ApprovalMode {
  MANUAL_REVIEW
  QUALITY_GATED
  FULL_WORKFLOW
}

enum AccessTier {
  NOT_CONNECTED
  TRIAL_SANDBOX
  STANDARD_PENDING
  STANDARD_APPROVED
  RECONNECT_REQUIRED
  ERROR
}

enum PinStatus {
  DRAFT
  ANALYZING
  GENERATED
  EVALUATING
  NEEDS_REVIEW
  AUTO_APPROVED
  APPROVED
  SCHEDULED
  DRY_RUN_READY
  PROCESSING
  PUBLISHED
  REJECTED
  REGENERATE_REQUIRED
  RETRY_WAIT
  FAILED
  AUTH_REQUIRED
  RATE_LIMITED
  CANCELLED
  NEEDS_ATTENTION
}

enum JobStatus {
  PENDING
  LOCKED
  COMPLETED
  FAILED
  CANCELLED
}

// ---------------------------------------------------------
// USER & SECURITY
// ---------------------------------------------------------

model User {
  id            String    @id @default(uuid())
  email         String    @unique
  passwordHash  String    @map("password_hash")
  fullName      String    @map("full_name")
  role          UserRole  @default(OWNER)
  isActive      Boolean   @default(true) @map("is_active")
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")

  websites          Website[]
  niches            Niche[]
  campaigns         Campaign[]
  pinterestAccounts PinterestAccount[]
  auditLogs         AuditLog[]

  @@map("users")
}

model AuditLog {
  id           String   @id @default(uuid())
  userId       String?  @map("user_id")
  action       String
  resourceType String   @map("resource_type")
  resourceId   String?  @map("resource_id")
  diffJson     Json?    @map("diff_json")
  ipAddress    String?  @map("ip_address")
  userAgent    String?  @map("user_agent")
  createdAt    DateTime @default(now()) @map("created_at")

  user User? @relation(fields: [userId], references: [id], onDelete: SetNull)

  @@index([resourceType, resourceId])
  @@index([createdAt])
  @@map("audit_logs")
}

// ---------------------------------------------------------
// WEBSITES & ARTICLES
// ---------------------------------------------------------

model Website {
  id                 String       @id @default(uuid())
  userId             String       @map("user_id")
  name               String
  domain             String       @unique
  baseUrl            String       @map("base_url")
  platform           PlatformType @default(WORDPRESS)
  rssUrl             String?      @map("rss_url")
  sitemapUrl         String?      @map("sitemap_url")
  wpRestUrl          String?      @map("wp_rest_url")
  defaultLanguage    String       @default("en") @map("default_language")
  targetCountry      String       @default("US") @map("target_country")
  timezone           String       @default("UTC")
  importFrequencyMin Int          @default(60) @map("import_frequency_min")
  isActive           Boolean      @default(true) @map("is_active")
  lastSyncAt         DateTime?    @map("last_sync_at")
  lastSyncError      String?      @map("last_sync_error")
  createdAt          DateTime     @default(now()) @map("created_at")
  updatedAt          DateTime     @updatedAt @map("updated_at")

  user               User                 @relation(fields: [userId], references: [id], onDelete: Cascade)
  credentials        WebsiteCredential[]
  syncLogs           WebsiteSync[]
  articles           Article[]
  campaigns          Campaign[]
  websiteAnalytics   WebsiteAnalyticsDaily[]
  pageAnalytics      PageAnalyticsDaily[]
  adSenseReports     AdSenseReport[]

  @@index([userId])
  @@map("websites")
}

model WebsiteCredential {
  id             String   @id @default(uuid())
  websiteId      String   @map("website_id")
  authType       String   @default("APPLICATION_PASSWORD") @map("auth_type")
  username       String?
  encryptedSecret String  @map("encrypted_secret")
  iv             String
  tag            String
  createdAt      DateTime @default(now()) @map("created_at")

  website Website @relation(fields: [websiteId], references: [id], onDelete: Cascade)

  @@map("website_credentials")
}

model WebsiteSync {
  id             String    @id @default(uuid())
  websiteId      String    @map("website_id")
  status         String
  articlesFound  Int       @default(0) @map("articles_found")
  articlesNew    Int       @default(0) @map("articles_new")
  articlesUpdated Int      @default(0) @map("articles_updated")
  errorMessage   String?   @map("error_message")
  startedAt      DateTime  @default(now()) @map("started_at")
  completedAt    DateTime? @map("completed_at")

  website Website @relation(fields: [websiteId], references: [id], onDelete: Cascade)

  @@index([websiteId, startedAt])
  @@map("website_syncs")
}

model Article {
  id             String    @id @default(uuid())
  websiteId      String    @map("website_id")
  canonicalUrl   String    @map("canonical_url")
  title          String
  excerpt        String?   @db.Text
  content        String    @db.Text
  featuredImage  String?   @map("featured_image")
  author         String?
  categories     String[]  @default([])
  tags           String[]  @default([])
  publishDate    DateTime? @map("publish_date")
  wordCount      Int       @default(0) @map("word_count")
  contentHash    String    @map("content_hash")
  healthStatus   String    @default("UNCHECKED") @map("health_status")
  healthDetails  Json?     @map("health_details")
  isDeleted      Boolean   @default(false) @map("is_deleted")
  createdAt      DateTime  @default(now()) @map("created_at")
  updatedAt      DateTime  @updatedAt @map("updated_at")

  website        Website           @relation(fields: [websiteId], references: [id], onDelete: Cascade)
  versions       ArticleVersion[]
  analyses       ArticleAnalysis[]
  creatives      PinCreative[]
  costRecords    CostRecord[]

  @@unique([websiteId, canonicalUrl])
  @@index([websiteId, contentHash])
  @@map("articles")
}

model ArticleVersion {
  id          String   @id @default(uuid())
  articleId   String   @map("article_id")
  contentHash String   @map("content_hash")
  title       String
  content     String   @db.Text
  detectedAt  DateTime @default(now()) @map("detected_at")

  article Article @relation(fields: [articleId], references: [id], onDelete: Cascade)

  @@index([articleId])
  @@map("article_versions")
}

// ---------------------------------------------------------
// NICHES & CAMPAIGNS
// ---------------------------------------------------------

model Niche {
  id             String    @id @default(uuid())
  userId         String    @map("user_id")
  name           String
  description    String?   @db.Text
  audienceProfile String?  @map("audience_profile") @db.Text
  targetCountry  String    @default("US") @map("target_country")
  language       String    @default("en")
  keywordSeeds   String[]  @default([]) @map("keyword_seeds")
  brandVoice     String?   @map("brand_voice")
  visualStyle    String?   @map("visual_style")
  contentExclusions String[] @default([]) @map("content_exclusions")
  createdAt      DateTime  @default(now()) @map("created_at")
  updatedAt      DateTime  @updatedAt @map("updated_at")

  user          User           @relation(fields: [userId], references: [id], onDelete: Cascade)
  campaigns     Campaign[]
  boardMappings BoardMapping[]

  @@index([userId])
  @@map("niches")
}

model Campaign {
  id               String       @id @default(uuid())
  userId           String       @map("user_id")
  websiteId        String       @map("website_id")
  nicheId          String       @map("niche_id")
  name             String
  approvalMode     ApprovalMode @default(MANUAL_REVIEW) @map("approval_mode")
  qualityThreshold Int          @default(80) @map("quality_threshold")
  dailyPinCap      Int          @default(5) @map("daily_pin_cap")
  creativeCount    Int          @default(5) @map("creative_count")
  utmTemplate      String?      @map("utm_template")
  isActive         Boolean      @default(true) @map("is_active")
  createdAt        DateTime     @default(now()) @map("created_at")
  updatedAt        DateTime     @updatedAt @map("updated_at")

  user            User             @relation(fields: [userId], references: [id], onDelete: Cascade)
  website         Website          @relation(fields: [websiteId], references: [id], onDelete: Cascade)
  niche           Niche            @relation(fields: [nicheId], references: [id], onDelete: Cascade)
  boardMappings   BoardMapping[]
  creatives       PinCreative[]
  automationRules AutomationRule[]

  @@index([userId])
  @@index([websiteId])
  @@map("campaigns")
}

// ---------------------------------------------------------
// PINTEREST INTEGRATION
// ---------------------------------------------------------

model PinterestAccount {
  id             String     @id @default(uuid())
  userId         String     @map("user_id")
  pinterestUserId String    @unique @map("pinterest_user_id")
  username       String?
  displayName    String?    @map("display_name")
  avatarUrl      String?    @map("avatar_url")
  accessTier     AccessTier @default(NOT_CONNECTED) @map("access_tier")
  grantedScopes  String[]   @default([]) @map("granted_scopes")
  isActive       Boolean    @default(true) @map("is_active")
  lastApiCheckAt DateTime?  @map("last_api_check_at")
  lastPublishAt  DateTime?  @map("last_publish_at")
  createdAt      DateTime   @default(now()) @map("created_at")
  updatedAt      DateTime   @updatedAt @map("updated_at")

  user           User               @relation(fields: [userId], references: [id], onDelete: Cascade)
  token          EncryptedToken?
  boards         Board[]
  pins           Pin[]
  apiHealthEvents ApiHealthEvent[]

  @@index([userId])
  @@map("pinterest_accounts")
}

model EncryptedToken {
  id                  String    @id @default(uuid())
  pinterestAccountId  String    @unique @map("pinterest_account_id")
  encryptedAccessToken String   @map("encrypted_access_token") @db.Text
  encryptedRefreshToken String? @map("encrypted_refresh_token") @db.Text
  iv                  String
  tag                 String
  keyVersion          Int       @default(1) @map("key_version")
  expiresAt           DateTime? @map("expires_at")
  updatedAt           DateTime  @updatedAt @map("updated_at")

  account PinterestAccount @relation(fields: [pinterestAccountId], references: [id], onDelete: Cascade)

  @@map("encrypted_tokens")
}

model Board {
  id              String   @id @default(uuid())
  accountId       String   @map("account_id")
  externalBoardId String   @unique @map("external_board_id")
  name            String
  description     String?  @db.Text
  privacy         String   @default("PUBLIC")
  pinCount        Int      @default(0) @map("pin_count")
  isSyncActive    Boolean  @default(true) @map("is_sync_active")
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @updatedAt @map("updated_at")

  account         PinterestAccount         @relation(fields: [accountId], references: [id], onDelete: Cascade)
  boardMappings   BoardMapping[]
  pins            Pin[]
  analytics       PinterestAnalyticsDaily[]

  @@index([accountId])
  @@map("boards")
}

model BoardMapping {
  id         String   @id @default(uuid())
  nicheId    String   @map("niche_id")
  campaignId String   @map("campaign_id")
  boardId    String   @map("board_id")
  isDefault  Boolean  @default(false) @map("is_default")
  createdAt  DateTime @default(now()) @map("created_at")

  niche    Niche    @relation(fields: [nicheId], references: [id], onDelete: Cascade)
  campaign Campaign @relation(fields: [campaignId], references: [id], onDelete: Cascade)
  board    Board    @relation(fields: [boardId], references: [id], onDelete: Cascade)

  @@unique([campaignId, boardId])
  @@map("board_mappings")
}

// ---------------------------------------------------------
// AI STUDIO & CREATIVE GENERATION
// ---------------------------------------------------------

model ArticleAnalysis {
  id               String   @id @default(uuid())
  articleId        String   @map("article_id")
  mainTopic        String   @map("main_topic")
  searchIntent     String   @map("search_intent")
  audience         String
  articleSummary   String   @map("article_summary") @db.Text
  keyPoints        String[] @default([]) @map("key_points")
  primaryKeywords  String[] @default([]) @map("primary_keywords")
  secondaryKeywords String[] @default([]) @map("secondary_keywords")
  contentAngles    Json     @map("content_angles")
  claimsToVerify   String[] @default([]) @map("claims_to_verify")
  recommendedBoard String?  @map("recommended_board")
  rawJson          Json     @map("raw_json")
  provider         String
  model            String
  createdAt        DateTime @default(now()) @map("created_at")

  article  Article      @relation(fields: [articleId], references: [id], onDelete: Cascade)
  concepts PinConcept[]

  @@index([articleId])
  @@map("article_analyses")
}

model PinConcept {
  id                String   @id @default(uuid())
  analysisId        String   @map("analysis_id")
  angleType         String   @map("angle_type")
  headline          String
  conceptHook       String   @map("concept_hook") @db.Text
  targetKeywords    String[] @default([]) @map("target_keywords")
  visualSuggestion  String?  @map("visual_suggestion") @db.Text
  createdAt         DateTime @default(now()) @map("created_at")

  analysis  ArticleAnalysis @relation(fields: [analysisId], references: [id], onDelete: Cascade)
  creatives PinCreative[]

  @@index([analysisId])
  @@map("pin_concepts")
}

model PinCreative {
  id             String    @id @default(uuid())
  articleId      String    @map("article_id")
  campaignId     String    @map("campaign_id")
  conceptId      String?   @map("concept_id")
  title          String
  description    String    @db.Text
  altText        String?   @map("alt_text")
  destinationUrl String    @map("destination_url")
  templateId     String    @map("template_id")
  imageUrl       String    @map("image_url")
  thumbnailUrl   String?   @map("thumbnail_url")
  qualityScore   Int?      @map("quality_score")
  status         PinStatus @default(DRAFT)
  rejectionReason String?  @map("rejection_reason")
  createdAt      DateTime  @default(now()) @map("created_at")
  updatedAt      DateTime  @updatedAt @map("updated_at")

  article      Article        @relation(fields: [articleId], references: [id], onDelete: Cascade)
  campaign     Campaign       @relation(fields: [campaignId], references: [id], onDelete: Cascade)
  concept      PinConcept?    @relation(fields: [conceptId], references: [id], onDelete: SetNull)
  qualityCheck QualityCheck?
  mediaAssets  MediaAsset[]
  pins         Pin[]

  @@index([articleId])
  @@index([campaignId])
  @@index([status])
  @@map("pin_creatives")
}

model MediaAsset {
  id          String   @id @default(uuid())
  creativeId  String   @map("creative_id")
  storageKey  String   @map("storage_key")
  publicUrl   String   @map("public_url")
  mimeType    String   @default("image/png") @map("mime_type")
  fileSize    Int      @map("file_size")
  width       Int      @default(1000)
  height      Int      @default(1500)
  sha256Hash  String   @map("sha256_hash")
  phash       String?
  createdAt   DateTime @default(now()) @map("created_at")

  creative PinCreative @relation(fields: [creativeId], references: [id], onDelete: Cascade)

  @@index([creativeId])
  @@index([sha256Hash])
  @@index([phash])
  @@map("media_assets")
}

model QualityCheck {
  id               String   @id @default(uuid())
  creativeId       String   @unique @map("creative_id")
  totalScore       Int      @map("total_score")
  relevanceScore   Int      @map("relevance_score")
  accuracyScore    Int      @map("accuracy_score")
  visualScore      Int      @map("visual_score")
  copyScore        Int      @map("copy_score")
  keywordScore     Int      @map("keyword_score")
  originalityScore Int      @map("originality_score")
  technicalScore   Int      @map("technical_score")
  hardFails        String[] @default([]) @map("hard_fails")
  reasons          Json
  checkedAt        DateTime @default(now()) @map("checked_at")

  creative PinCreative @relation(fields: [creativeId], references: [id], onDelete: Cascade)

  @@map("quality_checks")
}

// ---------------------------------------------------------
// SCHEDULING & PUBLISHING
// ---------------------------------------------------------

model Pin {
  id              String    @id @default(uuid())
  creativeId      String    @map("creative_id")
  accountId       String    @map("account_id")
  boardId         String    @map("board_id")
  status          PinStatus @default(SCHEDULED)
  externalPinId   String?   @unique @map("external_pin_id")
  externalPinUrl  String?   @map("external_pin_url")
  idempotencyKey  String    @unique @map("idempotency_key")
  scheduledFor    DateTime  @map("scheduled_for")
  publishedAt     DateTime? @map("published_at")
  lastError       String?   @map("last_error")
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")

  creative     PinCreative               @relation(fields: [creativeId], references: [id], onDelete: Cascade)
  account      PinterestAccount          @relation(fields: [accountId], references: [id], onDelete: Cascade)
  board        Board                     @relation(fields: [boardId], references: [id], onDelete: Cascade)
  scheduledJob ScheduledJob?
  publishLogs  PublishLog[]
  analytics    PinterestAnalyticsDaily[]

  @@index([accountId, status])
  @@index([scheduledFor])
  @@map("pins")
}

model ScheduledJob {
  id          String    @id @default(uuid())
  pinId       String    @unique @map("pin_id")
  queueJobId  String?   @map("queue_job_id")
  status      JobStatus @default(PENDING)
  runAt       DateTime  @map("run_at")
  lockedAt    DateTime? @map("locked_at")
  lockedBy    String?   @map("locked_by")
  attempts    Int       @default(0)
  maxAttempts Int       @default(3) @map("max_attempts")
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")

  pin         Pin          @relation(fields: [pinId], references: [id], onDelete: Cascade)
  jobAttempts JobAttempt[]

  @@index([status, runAt])
  @@map("scheduled_jobs")
}

model JobAttempt {
  id           String    @id @default(uuid())
  jobId        String    @map("job_id")
  attemptNo    Int       @map("attempt_no")
  status       String
  httpStatus   Int?      @map("http_status")
  errorMessage String?   @map("error_message")
  responseBody Json?     @map("response_body")
  startedAt    DateTime  @default(now()) @map("started_at")
  completedAt  DateTime? @map("completed_at")

  job ScheduledJob @relation(fields: [jobId], references: [id], onDelete: Cascade)

  @@index([jobId])
  @@map("job_attempts")
}

model PublishLog {
  id            String   @id @default(uuid())
  pinId         String   @map("pin_id")
  externalPinId String?  @map("external_pin_id")
  status        String
  durationMs    Int      @map("duration_ms")
  responseBody  Json?    @map("response_body")
  createdAt     DateTime @default(now()) @map("created_at")

  pin Pin @relation(fields: [pinId], references: [id], onDelete: Cascade)

  @@index([pinId])
  @@map("publish_logs")
}

// ---------------------------------------------------------
// ANALYTICS & MONETIZATION
// ---------------------------------------------------------

model PinterestAnalyticsDaily {
  id             String   @id @default(uuid())
  pinId          String   @map("pin_id")
  boardId        String   @map("board_id")
  date           DateTime @db.Date
  impressions    Int      @default(0)
  saves          Int      @default(0)
  pinClicks      Int      @default(0) @map("pin_clicks")
  outboundClicks Int      @default(0) @map("outbound_clicks")
  syncedAt       DateTime @default(now()) @map("synced_at")

  pin   Pin   @relation(fields: [pinId], references: [id], onDelete: Cascade)
  board Board @relation(fields: [boardId], references: [id], onDelete: Cascade)

  @@unique([pinId, date])
  @@index([boardId, date])
  @@map("pinterest_analytics_daily")
}

model WebsiteAnalyticsDaily {
  id              String   @id @default(uuid())
  websiteId       String   @map("website_id")
  date            DateTime @db.Date
  sessions        Int      @default(0)
  engagedSessions Int      @default(0) @map("engaged_sessions")
  pageviews       Int      @default(0)
  source          String   @default("pinterest")
  country         String   @default("US")
  syncedAt        DateTime @default(now()) @map("synced_at")

  website Website @relation(fields: [websiteId], references: [id], onDelete: Cascade)

  @@unique([websiteId, date, source, country])
  @@map("website_analytics_daily")
}

model PageAnalyticsDaily {
  id              String   @id @default(uuid())
  websiteId       String   @map("website_id")
  path            String
  date            DateTime @db.Date
  sessions        Int      @default(0)
  engagedSessions Int      @default(0) @map("engaged_sessions")
  pageviews       Int      @default(0)
  source          String   @default("pinterest")
  syncedAt        DateTime @default(now()) @map("synced_at")

  website Website @relation(fields: [websiteId], references: [id], onDelete: Cascade)

  @@unique([websiteId, path, date, source])
  @@index([websiteId, date])
  @@map("page_analytics_daily")
}

model AdSenseReport {
  id                 String   @id @default(uuid())
  websiteId          String   @map("website_id")
  date               DateTime @db.Date
  estimatedEarnings  Decimal  @map("estimated_earnings") @db.Decimal(10, 4)
  pageViews          Int      @default(0) @map("page_views")
  adImpressions      Int      @default(0) @map("ad_impressions")
  pageRpm            Decimal  @default(0) @map("page_rpm") @db.Decimal(10, 4)
  reportingDimension String   @default("SITE") @map("reporting_dimension")
  syncedAt           DateTime @default(now()) @map("synced_at")

  website Website @relation(fields: [websiteId], references: [id], onDelete: Cascade)

  @@unique([websiteId, date, reportingDimension])
  @@map("adsense_reports")
}

model CostRecord {
  id            String   @id @default(uuid())
  articleId     String?  @map("article_id")
  recordType    String   @map("record_type") // AI_TEXT, AI_IMAGE, STORAGE
  provider      String
  model         String
  inputTokens   Int      @default(0) @map("input_tokens")
  outputTokens  Int      @default(0) @map("output_tokens")
  imageCount    Int      @default(0) @map("image_count")
  estimatedCost Decimal  @map("estimated_cost") @db.Decimal(10, 6)
  currency      String   @default("USD")
  createdAt     DateTime @default(now()) @map("created_at")

  article Article? @relation(fields: [articleId], references: [id], onDelete: SetNull)

  @@index([articleId])
  @@index([createdAt])
  @@map("cost_records")
}

// ---------------------------------------------------------
// AUTOMATION & OPS
// ---------------------------------------------------------

model AutomationRule {
  id             String   @id @default(uuid())
  campaignId     String   @map("campaign_id")
  name           String
  triggerEvent   String   @map("trigger_event")
  conditionsJson Json     @map("conditions_json")
  actionsJson    Json     @map("actions_json")
  isEnabled      Boolean  @default(false) @map("is_enabled")
  maxSpendUsd    Decimal? @map("max_spend_usd") @db.Decimal(10, 2)
  currentSpendUsd Decimal @default(0) @map("current_spend_usd") @db.Decimal(10, 2)
  runCount       Int      @default(0) @map("run_count")
  createdAt      DateTime @default(now()) @map("created_at")
  updatedAt      DateTime @updatedAt @map("updated_at")

  campaign Campaign        @relation(fields: [campaignId], references: [id], onDelete: Cascade)
  runs     AutomationRun[]

  @@index([campaignId])
  @@map("automation_rules")
}

model AutomationRun {
  id           String    @id @default(uuid())
  ruleId       String    @map("rule_id")
  triggerData  Json      @map("trigger_data")
  outcome      String
  executionLog Json?     @map("execution_log")
  status       String
  durationMs   Int       @map("duration_ms")
  startedAt    DateTime  @default(now()) @map("started_at")
  completedAt  DateTime? @map("completed_at")

  rule AutomationRule @relation(fields: [ruleId], references: [id], onDelete: Cascade)

  @@index([ruleId, startedAt])
  @@map("automation_runs")
}

model ApiHealthEvent {
  id                    String   @id @default(uuid())
  accountId             String?  @map("account_id")
  provider              String   // PINTEREST, GOOGLE, OPENAI, GEMINI
  eventType             String   // RATE_LIMIT_429, AUTH_FAIL_401, SERVER_ERROR_5XX
  statusCode            Int?     @map("status_code")
  message               String   @db.Text
  circuitBreakerTripped Boolean  @default(false) @map("circuit_breaker_tripped")
  createdAt             DateTime @default(now()) @map("created_at")

  account PinterestAccount? @relation(fields: [accountId], references: [id], onDelete: SetNull)

  @@index([provider, createdAt])
  @@map("api_health_events")
}
```
