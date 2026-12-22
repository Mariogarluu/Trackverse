-- ============================================================================
-- Trackverse v4: Translation cache & calendar date indexes
-- ============================================================================
-- Strictly scoped to `trackverse` schema; never touches `public.*`.
-- ============================================================================

CREATE TABLE IF NOT EXISTS trackverse.translations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_hash TEXT UNIQUE NOT NULL,
  source_lang TEXT,
  target_lang TEXT NOT NULL DEFAULT 'es',
  translated_text TEXT NOT NULL,
  provider TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_catalog_episodes_air_date
  ON trackverse.catalog_episodes (air_date)
  WHERE air_date IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_catalog_chapters_release_date
  ON trackverse.catalog_chapters (release_date)
  WHERE release_date IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_catalog_dlcs_release_date
  ON trackverse.catalog_dlcs (release_date)
  WHERE release_date IS NOT NULL;

REVOKE ALL ON trackverse.translations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON trackverse.translations TO anon, authenticated;
GRANT ALL ON trackverse.translations TO service_role;

ALTER TABLE trackverse.translations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read translations" ON trackverse.translations;
CREATE POLICY "Public read translations"
  ON trackverse.translations FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Service role insert translations" ON trackverse.translations;
CREATE POLICY "Service role insert translations"
  ON trackverse.translations FOR INSERT
  TO service_role
  WITH CHECK (true);

DROP POLICY IF EXISTS "Service role update translations" ON trackverse.translations;
CREATE POLICY "Service role update translations"
  ON trackverse.translations FOR UPDATE
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Service role delete translations" ON trackverse.translations;
CREATE POLICY "Service role delete translations"
  ON trackverse.translations FOR DELETE
  TO service_role
  USING (true);

NOTIFY pgrst, 'reload schema';
