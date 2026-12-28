BEGIN;
CREATE TABLE "site_feeds" (
  "website_id" TEXT PRIMARY KEY REFERENCES "websites"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "origin" TEXT NOT NULL, "challenge" TEXT NOT NULL, "public_id" TEXT, "board_name" TEXT, "verified_at" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "site_feeds_public_id_key" ON "site_feeds"("public_id");
CREATE TABLE "external_deliveries" (
  "id" TEXT PRIMARY KEY, "batch_id" TEXT NOT NULL, "creative_id" TEXT NOT NULL REFERENCES "pin_creatives"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "website_id" TEXT NOT NULL, "user_id" TEXT NOT NULL, "channel" TEXT NOT NULL CHECK ("channel" IN ('CSV','RSS')),
  "feed_id" TEXT, "board_name" TEXT NOT NULL, "release_at" TIMESTAMP(3) NOT NULL, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "title" TEXT NOT NULL, "description" TEXT NOT NULL, "destination_url" TEXT NOT NULL,
  "source_image" TEXT NOT NULL, "image_url" TEXT NOT NULL, "image_bytes" INTEGER NOT NULL, "image_sha256" TEXT NOT NULL
);
CREATE UNIQUE INDEX "external_deliveries_creative_id_key" ON "external_deliveries"("creative_id");
CREATE INDEX "external_deliveries_user_id_release_at_idx" ON "external_deliveries"("user_id","release_at");
CREATE INDEX "external_deliveries_feed_id_release_at_idx" ON "external_deliveries"("feed_id","release_at");
CREATE INDEX "external_deliveries_user_id_batch_id_idx" ON "external_deliveries"("user_id","batch_id");
COMMIT;
