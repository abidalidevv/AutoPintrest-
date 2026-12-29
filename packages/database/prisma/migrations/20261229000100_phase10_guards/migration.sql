-- AlterTable
ALTER TABLE "websites"
  ADD COLUMN IF NOT EXISTS "next_sync_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "sync_lease_until" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "sync_lease_owner" TEXT,
  ADD COLUMN IF NOT EXISTS "sync_retry_count" INTEGER NOT NULL DEFAULT 0;

UPDATE "websites"
SET "next_sync_at" = COALESCE("last_sync_at" + (GREATEST("import_frequency_min", 5) * INTERVAL '1 minute'), NOW())
WHERE "next_sync_at" IS NULL;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "websites_is_active_next_sync_at_sync_lease_until_idx"
  ON "websites"("is_active", "next_sync_at", "sync_lease_until");

-- AlterTable
ALTER TABLE "generation_batches"
  ADD COLUMN IF NOT EXISTS "article_id" TEXT,
  ADD COLUMN IF NOT EXISTS "reserved_cost_usd" DOUBLE PRECISION NOT NULL DEFAULT 0.0;

UPDATE "generation_batches"
SET "article_id" = "job_payload"->>'articleId'
WHERE "article_id" IS NULL AND "job_payload" IS NOT NULL AND ("job_payload"->>'articleId') IS NOT NULL;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "generation_batches_article_id_status_idx"
  ON "generation_batches"("article_id", "status");

-- AlterTable
ALTER TABLE "external_deliveries"
  ADD COLUMN IF NOT EXISTS "preview_hash" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "external_deliveries_user_id_preview_hash_idx"
  ON "external_deliveries"("user_id", "preview_hash");
