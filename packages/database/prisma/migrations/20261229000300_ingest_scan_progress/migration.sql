BEGIN;
ALTER TABLE "websites" ADD COLUMN "wp_scan_id" TEXT, ADD COLUMN "sitemap_offset" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "articles" ADD COLUMN "wp_scan_id" TEXT;
ALTER TABLE "campaigns" ADD COLUMN "backfill_cursor" TEXT;
COMMIT;
