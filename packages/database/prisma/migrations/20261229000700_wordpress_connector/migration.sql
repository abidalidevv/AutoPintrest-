-- Additive optional WordPress Connector & per-site/campaign publishing method selection.
-- Strictly backward compatible: disabled by default and never alters existing data or workflows.

ALTER TABLE "websites"
  ADD COLUMN IF NOT EXISTS "preferred_publishing_method" TEXT NOT NULL DEFAULT 'PINTEREST_API',
  ADD COLUMN IF NOT EXISTS "wp_connector_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "wp_connector_url" TEXT,
  ADD COLUMN IF NOT EXISTS "wp_connector_token_hash" TEXT,
  ADD COLUMN IF NOT EXISTS "wp_connector_verified_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "wp_connector_last_push_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "wp_connector_last_error" TEXT;

ALTER TABLE "campaigns"
  ADD COLUMN IF NOT EXISTS "preferred_publishing_method" TEXT,
  ADD COLUMN IF NOT EXISTS "wp_connector_enabled" BOOLEAN NOT NULL DEFAULT false;
