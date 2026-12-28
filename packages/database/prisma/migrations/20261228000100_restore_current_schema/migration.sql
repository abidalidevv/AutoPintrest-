-- PostgreSQL 16. Upgrade the existing two-migration installation in place.
BEGIN;

-- CreateEnum
CREATE TYPE "BatchStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'PARTIALLY_FAILED', 'FAILED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "PinStatus" ADD VALUE 'REVIEWED' BEFORE 'AUTO_APPROVED';
ALTER TYPE "PinStatus" ADD VALUE 'SELECTED' BEFORE 'AUTO_APPROVED';
ALTER TYPE "PinStatus" ADD VALUE 'ARCHIVED';

-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "audience_instructions" TEXT,
ADD COLUMN     "brand_colors" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "brand_logo_url" TEXT,
ADD COLUMN     "destination_url" TEXT,
ADD COLUMN     "target_country" TEXT NOT NULL DEFAULT 'US',
ADD COLUMN     "target_keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "topic_brief" TEXT,
ADD COLUMN     "visual_style" TEXT;

-- AlterTable
ALTER TABLE "pin_creatives" ADD COLUMN     "batch_id" TEXT,
ALTER COLUMN "article_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "websites" ADD COLUMN     "adsense_account_id" TEXT,
ADD COLUMN     "ga4_property_id" TEXT;

-- CreateTable
CREATE TABLE "generation_batches" (
    "id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "topic_brief" TEXT NOT NULL,
    "target_keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "destination_url" TEXT NOT NULL,
    "requested_count" INTEGER NOT NULL,
    "generated_count" INTEGER NOT NULL DEFAULT 0,
    "failed_count" INTEGER NOT NULL DEFAULT 0,
    "status" "BatchStatus" NOT NULL DEFAULT 'QUEUED',
    "provider" TEXT NOT NULL DEFAULT 'openai',
    "model" TEXT NOT NULL DEFAULT 'gpt-4o-mini',
    "token_cost_usd" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "image_cost_usd" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "error_details" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "generation_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "google_accounts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "google_email" TEXT NOT NULL,
    "display_name" TEXT,
    "avatar_url" TEXT,
    "granted_scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "ga4_property_id" TEXT,
    "ga4_property_name" TEXT,
    "adsense_account_id" TEXT,
    "adsense_account_name" TEXT,
    "last_sync_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "google_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "encrypted_google_tokens" (
    "id" TEXT NOT NULL,
    "google_account_id" TEXT NOT NULL,
    "encrypted_access_token" TEXT NOT NULL,
    "encrypted_refresh_token" TEXT,
    "iv" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "expires_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "encrypted_google_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pin_attributions_daily" (
    "id" TEXT NOT NULL,
    "pin_id" TEXT NOT NULL,
    "creative_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "pinterest_impressions" INTEGER NOT NULL DEFAULT 0,
    "pinterest_outbound_clicks" INTEGER NOT NULL DEFAULT 0,
    "ga4_sessions" INTEGER NOT NULL DEFAULT 0,
    "ga4_engaged_sessions" INTEGER NOT NULL DEFAULT 0,
    "ga4_pageviews" INTEGER NOT NULL DEFAULT 0,
    "session_share_ratio" DECIMAL(8,6) NOT NULL DEFAULT 0,
    "estimated_allocated_revenue_usd" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "revenue_attribution_type" TEXT NOT NULL DEFAULT 'ESTIMATED_ALLOCATION',
    "ai_cost_usd" DECIMAL(10,6) NOT NULL DEFAULT 0,
    "estimated_net_profit_usd" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pin_attributions_daily_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "generation_batches_campaign_id_idx" ON "generation_batches"("campaign_id");

-- CreateIndex
CREATE INDEX "generation_batches_user_id_idx" ON "generation_batches"("user_id");

-- CreateIndex
CREATE INDEX "generation_batches_status_idx" ON "generation_batches"("status");

-- CreateIndex
CREATE INDEX "google_accounts_user_id_idx" ON "google_accounts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "google_accounts_user_id_google_email_key" ON "google_accounts"("user_id", "google_email");

-- CreateIndex
CREATE UNIQUE INDEX "encrypted_google_tokens_google_account_id_key" ON "encrypted_google_tokens"("google_account_id");

-- CreateIndex
CREATE INDEX "pin_attributions_daily_creative_id_date_idx" ON "pin_attributions_daily"("creative_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "pin_attributions_daily_pin_id_date_key" ON "pin_attributions_daily"("pin_id", "date");

-- CreateIndex
CREATE INDEX "pin_creatives_batch_id_idx" ON "pin_creatives"("batch_id");

-- CreateIndex
CREATE INDEX "pin_creatives_created_at_idx" ON "pin_creatives"("created_at");

-- CreateIndex
CREATE INDEX "pin_creatives_quality_score_idx" ON "pin_creatives"("quality_score");

-- AddForeignKey
ALTER TABLE "pin_creatives" ADD CONSTRAINT "pin_creatives_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "generation_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generation_batches" ADD CONSTRAINT "generation_batches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_accounts" ADD CONSTRAINT "google_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encrypted_google_tokens" ADD CONSTRAINT "encrypted_google_tokens_google_account_id_fkey" FOREIGN KEY ("google_account_id") REFERENCES "google_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pin_attributions_daily" ADD CONSTRAINT "pin_attributions_daily_pin_id_fkey" FOREIGN KEY ("pin_id") REFERENCES "pins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pin_attributions_daily" ADD CONSTRAINT "pin_attributions_daily_creative_id_fkey" FOREIGN KEY ("creative_id") REFERENCES "pin_creatives"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
