ALTER TABLE "websites" ADD COLUMN IF NOT EXISTS "wp_resume_page" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "articles" ADD COLUMN IF NOT EXISTS "removed_at" TIMESTAMP(3);

ALTER TABLE "campaigns"
  ADD COLUMN IF NOT EXISTS "auto_generate_on_ingest" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "ingest_start_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "eligible_categories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "backfill_mode" TEXT NOT NULL DEFAULT 'NEW_ONLY',
  ADD COLUMN IF NOT EXISTS "ingest_target_count" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS "ingest_chunk_size" INTEGER NOT NULL DEFAULT 25,
  ADD COLUMN IF NOT EXISTS "policy_revision" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "external_deliveries" ADD COLUMN IF NOT EXISTS "held_reason" TEXT;

CREATE TABLE IF NOT EXISTS "article_version_events" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "website_id" TEXT NOT NULL,
  "article_id" TEXT NOT NULL,
  "article_version_id" TEXT NOT NULL,
  "campaign_id" TEXT NOT NULL,
  "policy_revision" INTEGER NOT NULL DEFAULT 1,
  "chunk_index" INTEGER NOT NULL DEFAULT 0,
  "event_type" TEXT NOT NULL,
  "target_count" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "generation_batch_id" TEXT,
  "queue_check_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "article_version_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "article_version_events_user_id_website_id_article_version_id_campaign_id_policy_revision_chunk_index_key"
  ON "article_version_events"("user_id", "website_id", "article_version_id", "campaign_id", "policy_revision", "chunk_index");

CREATE INDEX IF NOT EXISTS "article_version_events_status_queue_check_at_idx"
  ON "article_version_events"("status", "queue_check_at");

CREATE INDEX IF NOT EXISTS "article_version_events_campaign_id_status_idx"
  ON "article_version_events"("campaign_id", "status");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'article_version_events_website_id_fkey') THEN
    ALTER TABLE "article_version_events" ADD CONSTRAINT "article_version_events_website_id_fkey"
      FOREIGN KEY ("website_id") REFERENCES "websites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'article_version_events_article_id_fkey') THEN
    ALTER TABLE "article_version_events" ADD CONSTRAINT "article_version_events_article_id_fkey"
      FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'article_version_events_article_version_id_fkey') THEN
    ALTER TABLE "article_version_events" ADD CONSTRAINT "article_version_events_article_version_id_fkey"
      FOREIGN KEY ("article_version_id") REFERENCES "article_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'article_version_events_campaign_id_fkey') THEN
    ALTER TABLE "article_version_events" ADD CONSTRAINT "article_version_events_campaign_id_fkey"
      FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
