-- ============================================================================
-- Trackverse v3: Social privacy, custom lists & friend-aware RLS
-- ============================================================================
-- Strictly scoped to the `trackverse` schema; never touches `public.*`.
-- ============================================================================

-- 1. Profile privacy flag (public by default for signed-in users; private = friends only)
ALTER TABLE trackverse.profiles
  ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT FALSE;

-- Allow authenticated users to search/discover profiles by username
DROP POLICY IF EXISTS "Users can view own or linked profiles" ON trackverse.profiles;
DROP POLICY IF EXISTS "Authenticated users can view profiles" ON trackverse.profiles;
CREATE POLICY "Authenticated users can view profiles"
  ON trackverse.profiles FOR SELECT
  TO authenticated
  USING (true);

-- 2. Helper function (SECURITY DEFINER, avoids RLS recursion)
CREATE OR REPLACE FUNCTION trackverse.can_view_user(target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = trackverse, pg_temp
AS $$
  SELECT
    target_user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM trackverse.profiles p
      WHERE p.id = target_user_id
        AND p.is_private = FALSE
    )
    OR EXISTS (
      SELECT 1
      FROM trackverse.friendships f
      WHERE f.status = 'accepted'
        AND (
          (f.requester_id = auth.uid() AND f.receiver_id = target_user_id)
          OR (f.receiver_id = auth.uid() AND f.requester_id = target_user_id)
        )
    );
$$;

REVOKE ALL ON FUNCTION trackverse.can_view_user(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION trackverse.can_view_user(UUID) TO authenticated, service_role;

-- 3. Update SELECT policy on user_media_items to respect privacy / friends
DROP POLICY IF EXISTS "Users can view own user_media_items" ON trackverse.user_media_items;
DROP POLICY IF EXISTS "Users can view permitted user_media_items" ON trackverse.user_media_items;
CREATE POLICY "Users can view permitted user_media_items"
  ON trackverse.user_media_items FOR SELECT
  TO authenticated
  USING (trackverse.can_view_user(user_id));

-- 4. Custom Lists (Letterboxd-style collections)
CREATE TABLE IF NOT EXISTS trackverse.custom_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES trackverse.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(BTRIM(title)) > 0),
  description TEXT,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'friends', 'private')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trackverse.custom_list_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id UUID NOT NULL REFERENCES trackverse.custom_lists(id) ON DELETE CASCADE,
  media_type TEXT NOT NULL CHECK (media_type IN ('game', 'show', 'movie', 'anime', 'book', 'manga')),
  external_id TEXT NOT NULL,
  title TEXT NOT NULL,
  cover_url TEXT,
  position INT NOT NULL DEFAULT 0,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (list_id, external_id)
);

CREATE INDEX IF NOT EXISTS idx_custom_lists_user_id
  ON trackverse.custom_lists (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_custom_list_items_list_id
  ON trackverse.custom_list_items (list_id, position, added_at DESC);

DROP TRIGGER IF EXISTS trg_custom_lists_updated_at ON trackverse.custom_lists;
CREATE TRIGGER trg_custom_lists_updated_at
  BEFORE UPDATE ON trackverse.custom_lists
  FOR EACH ROW EXECUTE FUNCTION trackverse.set_updated_at();

-- Grants
REVOKE ALL ON trackverse.custom_lists, trackverse.custom_list_items FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON trackverse.custom_lists, trackverse.custom_list_items TO authenticated;
GRANT ALL ON trackverse.custom_lists, trackverse.custom_list_items TO service_role;

-- RLS
ALTER TABLE trackverse.custom_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.custom_list_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view permitted custom_lists" ON trackverse.custom_lists;
CREATE POLICY "Users can view permitted custom_lists"
  ON trackverse.custom_lists FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR (visibility = 'public' AND trackverse.can_view_user(user_id))
    OR (
      visibility = 'friends'
      AND EXISTS (
        SELECT 1
        FROM trackverse.friendships f
        WHERE f.status = 'accepted'
          AND (
            (f.requester_id = auth.uid() AND f.receiver_id = custom_lists.user_id)
            OR (f.receiver_id = auth.uid() AND f.requester_id = custom_lists.user_id)
          )
      )
    )
  );

DROP POLICY IF EXISTS "Users can insert own custom_lists" ON trackverse.custom_lists;
CREATE POLICY "Users can insert own custom_lists"
  ON trackverse.custom_lists FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update own custom_lists" ON trackverse.custom_lists;
CREATE POLICY "Users can update own custom_lists"
  ON trackverse.custom_lists FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can delete own custom_lists" ON trackverse.custom_lists;
CREATE POLICY "Users can delete own custom_lists"
  ON trackverse.custom_lists FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can view permitted custom_list_items" ON trackverse.custom_list_items;
CREATE POLICY "Users can view permitted custom_list_items"
  ON trackverse.custom_list_items FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM trackverse.custom_lists l
      WHERE l.id = custom_list_items.list_id
    )
  );

DROP POLICY IF EXISTS "Users can insert own custom_list_items" ON trackverse.custom_list_items;
CREATE POLICY "Users can insert own custom_list_items"
  ON trackverse.custom_list_items FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM trackverse.custom_lists l
      WHERE l.id = custom_list_items.list_id
        AND l.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update own custom_list_items" ON trackverse.custom_list_items;
CREATE POLICY "Users can update own custom_list_items"
  ON trackverse.custom_list_items FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM trackverse.custom_lists l
      WHERE l.id = custom_list_items.list_id
        AND l.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete own custom_list_items" ON trackverse.custom_list_items;
CREATE POLICY "Users can delete own custom_list_items"
  ON trackverse.custom_list_items FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM trackverse.custom_lists l
      WHERE l.id = custom_list_items.list_id
        AND l.user_id = auth.uid()
    )
  );

NOTIFY pgrst, 'reload schema';
