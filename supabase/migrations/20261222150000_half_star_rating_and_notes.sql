-- ============================================================================
-- Trackverse: Half-star ratings (0.5..5.0, Letterboxd style) & personal notes
-- ============================================================================

ALTER TABLE trackverse.user_media_items
  DROP CONSTRAINT IF EXISTS user_media_items_rating_check;

ALTER TABLE trackverse.user_media_items
  ALTER COLUMN rating TYPE NUMERIC(2, 1) USING rating::NUMERIC(2, 1);

ALTER TABLE trackverse.user_media_items
  ADD CONSTRAINT user_media_items_rating_check
  CHECK (
    rating IS NULL
    OR (rating >= 0.5 AND rating <= 5.0 AND (rating * 2) = FLOOR(rating * 2))
  );

ALTER TABLE trackverse.user_media_items
  ADD COLUMN IF NOT EXISTS notes TEXT;

NOTIFY pgrst, 'reload schema';
