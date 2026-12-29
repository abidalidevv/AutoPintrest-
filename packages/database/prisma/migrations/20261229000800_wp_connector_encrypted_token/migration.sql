-- Additive columns for persistent encrypted pairing & optional automatic RSS scheduling.
-- Strictly backward compatible: disabled by default and never alters existing data.

ALTER TABLE "websites"
  ADD COLUMN IF NOT EXISTS "wp_connector_token_encrypted" TEXT,
  ADD COLUMN IF NOT EXISTS "wp_connector_auto_schedule" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "wp_connector_default_board" TEXT;
