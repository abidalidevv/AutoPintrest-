ALTER TABLE "websites"
  ADD COLUMN IF NOT EXISTS "brand_primary_color" TEXT,
  ADD COLUMN IF NOT EXISTS "brand_secondary_color" TEXT,
  ADD COLUMN IF NOT EXISTS "brand_surface_color" TEXT,
  ADD COLUMN IF NOT EXISTS "brand_accent_color" TEXT,
  ADD COLUMN IF NOT EXISTS "brand_font_sans" TEXT NOT NULL DEFAULT 'Noto Sans',
  ADD COLUMN IF NOT EXISTS "brand_font_serif" TEXT NOT NULL DEFAULT 'Noto Serif',
  ADD COLUMN IF NOT EXISTS "brand_logo_url" TEXT,
  ADD COLUMN IF NOT EXISTS "preferred_layouts" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "crop_position" TEXT NOT NULL DEFAULT 'attention';

ALTER TABLE "media_assets"
  ADD COLUMN IF NOT EXISTS "source_provider" TEXT,
  ADD COLUMN IF NOT EXISTS "source_url" TEXT,
  ADD COLUMN IF NOT EXISTS "photographer" TEXT,
  ADD COLUMN IF NOT EXISTS "license_name" TEXT,
  ADD COLUMN IF NOT EXISTS "attribution_required" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "credit_text" TEXT,
  ADD COLUMN IF NOT EXISTS "rights_verified" BOOLEAN NOT NULL DEFAULT false;
