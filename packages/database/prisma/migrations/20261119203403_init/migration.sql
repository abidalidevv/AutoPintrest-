-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'ADMIN', 'EDITOR');

-- CreateEnum
CREATE TYPE "PlatformType" AS ENUM ('WORDPRESS', 'RSS_ATOM', 'SITEMAP', 'CUSTOM_MANUAL');

-- CreateEnum
CREATE TYPE "ApprovalMode" AS ENUM ('MANUAL_REVIEW', 'QUALITY_GATED', 'FULL_WORKFLOW');

-- CreateEnum
CREATE TYPE "AccessTier" AS ENUM ('NOT_CONNECTED', 'TRIAL_SANDBOX', 'STANDARD_PENDING', 'STANDARD_APPROVED', 'RECONNECT_REQUIRED', 'ERROR');

-- CreateEnum
CREATE TYPE "PinStatus" AS ENUM ('DRAFT', 'ANALYZING', 'GENERATED', 'EVALUATING', 'NEEDS_REVIEW', 'AUTO_APPROVED', 'APPROVED', 'SCHEDULED', 'DRY_RUN_READY', 'PROCESSING', 'PUBLISHED', 'REJECTED', 'REGENERATE_REQUIRED', 'RETRY_WAIT', 'FAILED', 'AUTH_REQUIRED', 'RATE_LIMITED', 'CANCELLED', 'NEEDS_ATTENTION');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'LOCKED', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'OWNER',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "action" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT,
    "diff_json" JSONB,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "websites" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "base_url" TEXT NOT NULL,
    "platform" "PlatformType" NOT NULL DEFAULT 'WORDPRESS',
    "rss_url" TEXT,
    "sitemap_url" TEXT,
    "wp_rest_url" TEXT,
    "default_language" TEXT NOT NULL DEFAULT 'en',
    "target_country" TEXT NOT NULL DEFAULT 'US',
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "import_frequency_min" INTEGER NOT NULL DEFAULT 60,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_sync_at" TIMESTAMP(3),
    "last_sync_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "websites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "website_credentials" (
    "id" TEXT NOT NULL,
    "website_id" TEXT NOT NULL,
    "auth_type" TEXT NOT NULL DEFAULT 'APPLICATION_PASSWORD',
    "username" TEXT,
    "encrypted_secret" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "website_syncs" (
    "id" TEXT NOT NULL,
    "website_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "articles_found" INTEGER NOT NULL DEFAULT 0,
    "articles_new" INTEGER NOT NULL DEFAULT 0,
    "articles_updated" INTEGER NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "website_syncs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "articles" (
    "id" TEXT NOT NULL,
    "website_id" TEXT NOT NULL,
    "canonical_url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "excerpt" TEXT,
    "content" TEXT NOT NULL,
    "featured_image" TEXT,
    "author" TEXT,
    "categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "publish_date" TIMESTAMP(3),
    "word_count" INTEGER NOT NULL DEFAULT 0,
    "content_hash" TEXT NOT NULL,
    "health_status" TEXT NOT NULL DEFAULT 'UNCHECKED',
    "health_details" JSONB,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_versions" (
    "id" TEXT NOT NULL,
    "article_id" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "niches" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "audience_profile" TEXT,
    "target_country" TEXT NOT NULL DEFAULT 'US',
    "language" TEXT NOT NULL DEFAULT 'en',
    "keyword_seeds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "brand_voice" TEXT,
    "visual_style" TEXT,
    "content_exclusions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "niches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "website_id" TEXT NOT NULL,
    "niche_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "approval_mode" "ApprovalMode" NOT NULL DEFAULT 'MANUAL_REVIEW',
    "quality_threshold" INTEGER NOT NULL DEFAULT 80,
    "daily_pin_cap" INTEGER NOT NULL DEFAULT 5,
    "creative_count" INTEGER NOT NULL DEFAULT 5,
    "utm_template" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pinterest_accounts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "pinterest_user_id" TEXT NOT NULL,
    "username" TEXT,
    "display_name" TEXT,
    "avatar_url" TEXT,
    "access_tier" "AccessTier" NOT NULL DEFAULT 'NOT_CONNECTED',
    "granted_scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_api_check_at" TIMESTAMP(3),
    "last_publish_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pinterest_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "encrypted_tokens" (
    "id" TEXT NOT NULL,
    "pinterest_account_id" TEXT NOT NULL,
    "encrypted_access_token" TEXT NOT NULL,
    "encrypted_refresh_token" TEXT,
    "iv" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "expires_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "encrypted_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boards" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "external_board_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "privacy" TEXT NOT NULL DEFAULT 'PUBLIC',
    "pin_count" INTEGER NOT NULL DEFAULT 0,
    "is_sync_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "boards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board_mappings" (
    "id" TEXT NOT NULL,
    "niche_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "board_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_analyses" (
    "id" TEXT NOT NULL,
    "article_id" TEXT NOT NULL,
    "main_topic" TEXT NOT NULL,
    "search_intent" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "article_summary" TEXT NOT NULL,
    "key_points" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "primary_keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "secondary_keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "content_angles" JSONB NOT NULL,
    "claims_to_verify" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recommended_board" TEXT,
    "raw_json" JSONB NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pin_concepts" (
    "id" TEXT NOT NULL,
    "analysis_id" TEXT NOT NULL,
    "angle_type" TEXT NOT NULL,
    "headline" TEXT NOT NULL,
    "concept_hook" TEXT NOT NULL,
    "target_keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "visual_suggestion" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pin_concepts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pin_creatives" (
    "id" TEXT NOT NULL,
    "article_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "concept_id" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "alt_text" TEXT,
    "destination_url" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "image_url" TEXT NOT NULL,
    "thumbnail_url" TEXT,
    "quality_score" INTEGER,
    "status" "PinStatus" NOT NULL DEFAULT 'DRAFT',
    "rejection_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pin_creatives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" TEXT NOT NULL,
    "creative_id" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "public_url" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL DEFAULT 'image/png',
    "file_size" INTEGER NOT NULL,
    "width" INTEGER NOT NULL DEFAULT 1000,
    "height" INTEGER NOT NULL DEFAULT 1500,
    "sha256_hash" TEXT NOT NULL,
    "phash" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quality_checks" (
    "id" TEXT NOT NULL,
    "creative_id" TEXT NOT NULL,
    "total_score" INTEGER NOT NULL,
    "relevance_score" INTEGER NOT NULL,
    "accuracy_score" INTEGER NOT NULL,
    "visual_score" INTEGER NOT NULL,
    "copy_score" INTEGER NOT NULL,
    "keyword_score" INTEGER NOT NULL,
    "originality_score" INTEGER NOT NULL,
    "technical_score" INTEGER NOT NULL,
    "hard_fails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "reasons" JSONB NOT NULL,
    "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quality_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pins" (
    "id" TEXT NOT NULL,
    "creative_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "status" "PinStatus" NOT NULL DEFAULT 'SCHEDULED',
    "external_pin_id" TEXT,
    "external_pin_url" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "scheduled_for" TIMESTAMP(3) NOT NULL,
    "published_at" TIMESTAMP(3),
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scheduled_jobs" (
    "id" TEXT NOT NULL,
    "pin_id" TEXT NOT NULL,
    "queue_job_id" TEXT,
    "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
    "run_at" TIMESTAMP(3) NOT NULL,
    "locked_at" TIMESTAMP(3),
    "locked_by" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 3,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "scheduled_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_attempts" (
    "id" TEXT NOT NULL,
    "job_id" TEXT NOT NULL,
    "attempt_no" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "http_status" INTEGER,
    "error_message" TEXT,
    "response_body" JSONB,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "job_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publish_logs" (
    "id" TEXT NOT NULL,
    "pin_id" TEXT NOT NULL,
    "external_pin_id" TEXT,
    "status" TEXT NOT NULL,
    "duration_ms" INTEGER NOT NULL,
    "response_body" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "publish_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pinterest_analytics_daily" (
    "id" TEXT NOT NULL,
    "pin_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "saves" INTEGER NOT NULL DEFAULT 0,
    "pin_clicks" INTEGER NOT NULL DEFAULT 0,
    "outbound_clicks" INTEGER NOT NULL DEFAULT 0,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pinterest_analytics_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "website_analytics_daily" (
    "id" TEXT NOT NULL,
    "website_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "sessions" INTEGER NOT NULL DEFAULT 0,
    "engaged_sessions" INTEGER NOT NULL DEFAULT 0,
    "pageviews" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'pinterest',
    "country" TEXT NOT NULL DEFAULT 'US',
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_analytics_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "page_analytics_daily" (
    "id" TEXT NOT NULL,
    "website_id" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "sessions" INTEGER NOT NULL DEFAULT 0,
    "engaged_sessions" INTEGER NOT NULL DEFAULT 0,
    "pageviews" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'pinterest',
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "page_analytics_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "adsense_reports" (
    "id" TEXT NOT NULL,
    "website_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "estimated_earnings" DECIMAL(10,4) NOT NULL,
    "page_views" INTEGER NOT NULL DEFAULT 0,
    "ad_impressions" INTEGER NOT NULL DEFAULT 0,
    "page_rpm" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "reporting_dimension" TEXT NOT NULL DEFAULT 'SITE',
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "adsense_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cost_records" (
    "id" TEXT NOT NULL,
    "article_id" TEXT,
    "record_type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "image_count" INTEGER NOT NULL DEFAULT 0,
    "estimated_cost" DECIMAL(10,6) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cost_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_rules" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "trigger_event" TEXT NOT NULL,
    "conditions_json" JSONB NOT NULL,
    "actions_json" JSONB NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "max_spend_usd" DECIMAL(10,2),
    "current_spend_usd" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "run_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "automation_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_runs" (
    "id" TEXT NOT NULL,
    "rule_id" TEXT NOT NULL,
    "trigger_data" JSONB NOT NULL,
    "outcome" TEXT NOT NULL,
    "execution_log" JSONB,
    "status" TEXT NOT NULL,
    "duration_ms" INTEGER NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "automation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_health_events" (
    "id" TEXT NOT NULL,
    "account_id" TEXT,
    "provider" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "status_code" INTEGER,
    "message" TEXT NOT NULL,
    "circuit_breaker_tripped" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_health_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "audit_logs_resource_type_resource_id_idx" ON "audit_logs"("resource_type", "resource_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "websites_domain_key" ON "websites"("domain");

-- CreateIndex
CREATE INDEX "websites_user_id_idx" ON "websites"("user_id");

-- CreateIndex
CREATE INDEX "website_syncs_website_id_started_at_idx" ON "website_syncs"("website_id", "started_at");

-- CreateIndex
CREATE INDEX "articles_website_id_content_hash_idx" ON "articles"("website_id", "content_hash");

-- CreateIndex
CREATE UNIQUE INDEX "articles_website_id_canonical_url_key" ON "articles"("website_id", "canonical_url");

-- CreateIndex
CREATE INDEX "article_versions_article_id_idx" ON "article_versions"("article_id");

-- CreateIndex
CREATE INDEX "niches_user_id_idx" ON "niches"("user_id");

-- CreateIndex
CREATE INDEX "campaigns_user_id_idx" ON "campaigns"("user_id");

-- CreateIndex
CREATE INDEX "campaigns_website_id_idx" ON "campaigns"("website_id");

-- CreateIndex
CREATE UNIQUE INDEX "pinterest_accounts_pinterest_user_id_key" ON "pinterest_accounts"("pinterest_user_id");

-- CreateIndex
CREATE INDEX "pinterest_accounts_user_id_idx" ON "pinterest_accounts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "encrypted_tokens_pinterest_account_id_key" ON "encrypted_tokens"("pinterest_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "boards_external_board_id_key" ON "boards"("external_board_id");

-- CreateIndex
CREATE INDEX "boards_account_id_idx" ON "boards"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "board_mappings_campaign_id_board_id_key" ON "board_mappings"("campaign_id", "board_id");

-- CreateIndex
CREATE INDEX "article_analyses_article_id_idx" ON "article_analyses"("article_id");

-- CreateIndex
CREATE INDEX "pin_concepts_analysis_id_idx" ON "pin_concepts"("analysis_id");

-- CreateIndex
CREATE INDEX "pin_creatives_article_id_idx" ON "pin_creatives"("article_id");

-- CreateIndex
CREATE INDEX "pin_creatives_campaign_id_idx" ON "pin_creatives"("campaign_id");

-- CreateIndex
CREATE INDEX "pin_creatives_status_idx" ON "pin_creatives"("status");

-- CreateIndex
CREATE INDEX "media_assets_creative_id_idx" ON "media_assets"("creative_id");

-- CreateIndex
CREATE INDEX "media_assets_sha256_hash_idx" ON "media_assets"("sha256_hash");

-- CreateIndex
CREATE INDEX "media_assets_phash_idx" ON "media_assets"("phash");

-- CreateIndex
CREATE UNIQUE INDEX "quality_checks_creative_id_key" ON "quality_checks"("creative_id");

-- CreateIndex
CREATE UNIQUE INDEX "pins_external_pin_id_key" ON "pins"("external_pin_id");

-- CreateIndex
CREATE UNIQUE INDEX "pins_idempotency_key_key" ON "pins"("idempotency_key");

-- CreateIndex
CREATE INDEX "pins_account_id_status_idx" ON "pins"("account_id", "status");

-- CreateIndex
CREATE INDEX "pins_scheduled_for_idx" ON "pins"("scheduled_for");

-- CreateIndex
CREATE UNIQUE INDEX "scheduled_jobs_pin_id_key" ON "scheduled_jobs"("pin_id");

-- CreateIndex
CREATE INDEX "scheduled_jobs_status_run_at_idx" ON "scheduled_jobs"("status", "run_at");

-- CreateIndex
CREATE INDEX "job_attempts_job_id_idx" ON "job_attempts"("job_id");

-- CreateIndex
CREATE INDEX "publish_logs_pin_id_idx" ON "publish_logs"("pin_id");

-- CreateIndex
CREATE INDEX "pinterest_analytics_daily_board_id_date_idx" ON "pinterest_analytics_daily"("board_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "pinterest_analytics_daily_pin_id_date_key" ON "pinterest_analytics_daily"("pin_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "website_analytics_daily_website_id_date_source_country_key" ON "website_analytics_daily"("website_id", "date", "source", "country");

-- CreateIndex
CREATE INDEX "page_analytics_daily_website_id_date_idx" ON "page_analytics_daily"("website_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "page_analytics_daily_website_id_path_date_source_key" ON "page_analytics_daily"("website_id", "path", "date", "source");

-- CreateIndex
CREATE UNIQUE INDEX "adsense_reports_website_id_date_reporting_dimension_key" ON "adsense_reports"("website_id", "date", "reporting_dimension");

-- CreateIndex
CREATE INDEX "cost_records_article_id_idx" ON "cost_records"("article_id");

-- CreateIndex
CREATE INDEX "cost_records_created_at_idx" ON "cost_records"("created_at");

-- CreateIndex
CREATE INDEX "automation_rules_campaign_id_idx" ON "automation_rules"("campaign_id");

-- CreateIndex
CREATE INDEX "automation_runs_rule_id_started_at_idx" ON "automation_runs"("rule_id", "started_at");

-- CreateIndex
CREATE INDEX "api_health_events_provider_created_at_idx" ON "api_health_events"("provider", "created_at");

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "websites" ADD CONSTRAINT "websites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "website_credentials" ADD CONSTRAINT "website_credentials_website_id_fkey" FOREIGN KEY ("website_id") REFERENCES "websites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "website_syncs" ADD CONSTRAINT "website_syncs_website_id_fkey" FOREIGN KEY ("website_id") REFERENCES "websites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_website_id_fkey" FOREIGN KEY ("website_id") REFERENCES "websites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_versions" ADD CONSTRAINT "article_versions_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "niches" ADD CONSTRAINT "niches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_website_id_fkey" FOREIGN KEY ("website_id") REFERENCES "websites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_niche_id_fkey" FOREIGN KEY ("niche_id") REFERENCES "niches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pinterest_accounts" ADD CONSTRAINT "pinterest_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encrypted_tokens" ADD CONSTRAINT "encrypted_tokens_pinterest_account_id_fkey" FOREIGN KEY ("pinterest_account_id") REFERENCES "pinterest_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boards" ADD CONSTRAINT "boards_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "pinterest_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_mappings" ADD CONSTRAINT "board_mappings_niche_id_fkey" FOREIGN KEY ("niche_id") REFERENCES "niches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_mappings" ADD CONSTRAINT "board_mappings_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_mappings" ADD CONSTRAINT "board_mappings_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_analyses" ADD CONSTRAINT "article_analyses_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pin_concepts" ADD CONSTRAINT "pin_concepts_analysis_id_fkey" FOREIGN KEY ("analysis_id") REFERENCES "article_analyses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pin_creatives" ADD CONSTRAINT "pin_creatives_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pin_creatives" ADD CONSTRAINT "pin_creatives_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pin_creatives" ADD CONSTRAINT "pin_creatives_concept_id_fkey" FOREIGN KEY ("concept_id") REFERENCES "pin_concepts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_creative_id_fkey" FOREIGN KEY ("creative_id") REFERENCES "pin_creatives"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quality_checks" ADD CONSTRAINT "quality_checks_creative_id_fkey" FOREIGN KEY ("creative_id") REFERENCES "pin_creatives"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pins" ADD CONSTRAINT "pins_creative_id_fkey" FOREIGN KEY ("creative_id") REFERENCES "pin_creatives"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pins" ADD CONSTRAINT "pins_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "pinterest_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pins" ADD CONSTRAINT "pins_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_jobs" ADD CONSTRAINT "scheduled_jobs_pin_id_fkey" FOREIGN KEY ("pin_id") REFERENCES "pins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_attempts" ADD CONSTRAINT "job_attempts_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "scheduled_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publish_logs" ADD CONSTRAINT "publish_logs_pin_id_fkey" FOREIGN KEY ("pin_id") REFERENCES "pins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pinterest_analytics_daily" ADD CONSTRAINT "pinterest_analytics_daily_pin_id_fkey" FOREIGN KEY ("pin_id") REFERENCES "pins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pinterest_analytics_daily" ADD CONSTRAINT "pinterest_analytics_daily_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "website_analytics_daily" ADD CONSTRAINT "website_analytics_daily_website_id_fkey" FOREIGN KEY ("website_id") REFERENCES "websites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_analytics_daily" ADD CONSTRAINT "page_analytics_daily_website_id_fkey" FOREIGN KEY ("website_id") REFERENCES "websites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adsense_reports" ADD CONSTRAINT "adsense_reports_website_id_fkey" FOREIGN KEY ("website_id") REFERENCES "websites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_records" ADD CONSTRAINT "cost_records_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "automation_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_health_events" ADD CONSTRAINT "api_health_events_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "pinterest_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
