ALTER TABLE "media_assets"
  ADD COLUMN "hosting_state" TEXT NOT NULL DEFAULT 'LOCAL_ONLY',
  ADD COLUMN "hosted_url" TEXT,
  ADD COLUMN "verified_at" TIMESTAMP(3),
  ADD COLUMN "next_check_at" TIMESTAMP(3),
  ADD COLUMN "hosting_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "hosting_lease" TEXT,
  ADD COLUMN "hosting_error" TEXT;
CREATE INDEX "media_assets_next_check_at_id_idx" ON "media_assets"("next_check_at", "id");
