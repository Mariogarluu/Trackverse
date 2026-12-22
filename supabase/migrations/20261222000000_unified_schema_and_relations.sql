-- ============================================================================
-- Trackverse: Unified Isolated Schema & Relations Migration
-- ============================================================================
-- All Trackverse objects live inside the dedicated `trackverse` schema so the
-- project can be co-hosted inside a shared Supabase instance (e.g., Lol-Fantasy)
-- without touching `public.*` or attaching global triggers on `auth.users`.
--
-- Post-deploy checklist (manual / outside this migration):
--   1. Expose `trackverse` in Supabase Dashboard -> Settings -> API -> Exposed
--      schemas (e.g. `public, trackverse`) and in `supabase/config.toml`
--      (`[api] schemas = ["public", "trackverse"]`).
--   2. Initialize Supabase client with `{ db: { schema: 'trackverse' } }`.
--   3. Optionally enable the commented `pg_cron` schedule at the bottom.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS trackverse;

-- Schema-level grants
GRANT USAGE ON SCHEMA trackverse TO anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA trackverse
  GRANT SELECT ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA trackverse
  GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA trackverse
  GRANT USAGE, SELECT ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA trackverse
  GRANT EXECUTE ON FUNCTIONS TO service_role;

-- ----------------------------------------------------------------------------
-- Schema-local helper trigger for updated_at columns
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION trackverse.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = trackverse, pg_temp
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. PROFILES (isolated from public.profiles; no auth.users trigger)
-- ============================================================================
CREATE TABLE IF NOT EXISTS trackverse.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE NOT NULL,
  avatar_url TEXT,
  bio TEXT,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. CATALOG TABLES (public read, service_role write)
-- ============================================================================
CREATE TABLE IF NOT EXISTS trackverse.catalog_games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT UNIQUE,
  title TEXT NOT NULL,
  cover_url TEXT,
  backdrop_url TEXT,
  description TEXT,
  developer TEXT,
  release_year INT,
  time_to_beat NUMERIC(7, 2), -- hours (normalized from provider seconds / 3600)
  platforms TEXT[],
  rating NUMERIC(5, 2),
  release_status TEXT,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trackverse.catalog_shows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT UNIQUE,
  provider TEXT CHECK (provider IN ('tmdb', 'anilist')),
  title TEXT NOT NULL,
  cover_url TEXT,
  backdrop_url TEXT,
  description TEXT,
  network TEXT,
  total_seasons INT,
  total_episodes INT,
  is_anime BOOLEAN NOT NULL DEFAULT FALSE,
  rating NUMERIC(5, 2),
  release_status TEXT,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trackverse.catalog_movies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT UNIQUE,
  title TEXT NOT NULL,
  overview TEXT,
  poster_path TEXT,
  backdrop_url TEXT,
  release_date DATE,
  runtime INT, -- minutes
  vote_average NUMERIC(4, 2),
  release_status TEXT,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trackverse.catalog_books (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT UNIQUE,
  provider TEXT CHECK (provider IN ('google_books', 'open_library', 'anilist')),
  title TEXT NOT NULL,
  cover_url TEXT,
  backdrop_url TEXT,
  description TEXT,
  author TEXT,
  total_pages INT,
  total_chapters INT,
  total_volumes INT,
  type TEXT CHECK (type IN ('manga', 'novel', 'book')),
  rating NUMERIC(5, 2),
  release_status TEXT,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trackverse.catalog_seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  show_id UUID NOT NULL REFERENCES trackverse.catalog_shows(id) ON DELETE CASCADE,
  season_number INT NOT NULL,
  title TEXT,
  overview TEXT,
  episode_count INT,
  air_date DATE,
  poster_path TEXT,
  external_id TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (show_id, season_number)
);

CREATE TABLE IF NOT EXISTS trackverse.catalog_episodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  show_id UUID NOT NULL REFERENCES trackverse.catalog_shows(id) ON DELETE CASCADE,
  season_id UUID NOT NULL REFERENCES trackverse.catalog_seasons(id) ON DELETE CASCADE,
  episode_number INT NOT NULL,
  title TEXT,
  overview TEXT,
  air_date DATE,
  still_path TEXT,
  vote_average NUMERIC(4, 2),
  runtime INT,
  external_id TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (season_id, episode_number)
);

CREATE TABLE IF NOT EXISTS trackverse.catalog_chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id UUID NOT NULL REFERENCES trackverse.catalog_books(id) ON DELETE CASCADE,
  chapter_number NUMERIC(7, 2) NOT NULL, -- supports bonus chapters such as 10.5
  volume_number INT,
  title TEXT,
  release_date DATE,
  external_id TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (book_id, chapter_number)
);

CREATE TABLE IF NOT EXISTS trackverse.catalog_dlcs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_game_id UUID NOT NULL REFERENCES trackverse.catalog_games(id) ON DELETE CASCADE,
  external_id TEXT UNIQUE,
  title TEXT NOT NULL,
  cover_url TEXT,
  release_date DATE,
  time_to_beat_hours NUMERIC(7, 2),
  dlc_type TEXT NOT NULL CHECK (dlc_type IN ('dlc', 'expansion', 'season_pass')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trackverse.media_relations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type TEXT NOT NULL CHECK (source_type IN ('game', 'show', 'movie', 'anime', 'book', 'manga')),
  source_external_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('game', 'show', 'movie', 'anime', 'book', 'manga')),
  target_external_id TEXT NOT NULL,
  target_title TEXT NOT NULL,
  target_cover_url TEXT,
  relation_type TEXT NOT NULL CHECK (
    relation_type IN ('sequel', 'prequel', 'spinoff', 'adaptation', 'remake', 'same_franchise')
  ),
  release_date DATE,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_external_id, target_external_id, relation_type)
);

-- ============================================================================
-- 3. SOCIAL
-- ============================================================================
CREATE TABLE IF NOT EXISTS trackverse.friendships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES trackverse.profiles(id) ON DELETE CASCADE,
  receiver_id UUID NOT NULL REFERENCES trackverse.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (requester_id, receiver_id),
  CONSTRAINT friendships_no_self_request CHECK (requester_id <> receiver_id)
);

-- ============================================================================
-- 4. USER TRACKING & NOTIFICATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS trackverse.user_media_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES trackverse.profiles(id) ON DELETE CASCADE,
  game_id UUID REFERENCES trackverse.catalog_games(id) ON DELETE CASCADE,
  show_id UUID REFERENCES trackverse.catalog_shows(id) ON DELETE CASCADE,
  book_id UUID REFERENCES trackverse.catalog_books(id) ON DELETE CASCADE,
  movie_id UUID REFERENCES trackverse.catalog_movies(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'watching', 'completed', 'dropped')
  ),
  progress NUMERIC(8, 2) NOT NULL DEFAULT 0, -- hours (games), episodes (shows/anime), pages/chapters (books/manga), minutes (movies)
  rating INT CHECK (rating >= 1 AND rating <= 5),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT one_media_type_not_null CHECK (
    num_nonnulls(game_id, show_id, book_id, movie_id) = 1
  )
);

-- Partial UNIQUE indexes to prevent duplicate tracking per user & media item
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_media_items_user_game
  ON trackverse.user_media_items (user_id, game_id)
  WHERE game_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_media_items_user_show
  ON trackverse.user_media_items (user_id, show_id)
  WHERE show_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_media_items_user_book
  ON trackverse.user_media_items (user_id, book_id)
  WHERE book_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_media_items_user_movie
  ON trackverse.user_media_items (user_id, movie_id)
  WHERE movie_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS trackverse.user_episodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES trackverse.profiles(id) ON DELETE CASCADE,
  show_id UUID NOT NULL REFERENCES trackverse.catalog_shows(id) ON DELETE CASCADE,
  season_id UUID NOT NULL REFERENCES trackverse.catalog_seasons(id) ON DELETE CASCADE,
  episode_id UUID NOT NULL REFERENCES trackverse.catalog_episodes(id) ON DELETE CASCADE,
  watched BOOLEAN NOT NULL DEFAULT FALSE,
  watched_at TIMESTAMPTZ,
  rating INT CHECK (rating >= 1 AND rating <= 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, episode_id)
);

CREATE TABLE IF NOT EXISTS trackverse.user_chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES trackverse.profiles(id) ON DELETE CASCADE,
  book_id UUID NOT NULL REFERENCES trackverse.catalog_books(id) ON DELETE CASCADE,
  chapter_id UUID NOT NULL REFERENCES trackverse.catalog_chapters(id) ON DELETE CASCADE,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  UNIQUE (user_id, chapter_id)
);

CREATE TABLE IF NOT EXISTS trackverse.user_dlcs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES trackverse.profiles(id) ON DELETE CASCADE,
  game_id UUID NOT NULL REFERENCES trackverse.catalog_games(id) ON DELETE CASCADE,
  dlc_id UUID NOT NULL REFERENCES trackverse.catalog_dlcs(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'playing', 'completed', 'dropped')
  ),
  progress_hours NUMERIC(7, 2) NOT NULL DEFAULT 0 CHECK (progress_hours >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, dlc_id)
);

CREATE TABLE IF NOT EXISTS trackverse.user_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES trackverse.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (
    type IN ('new_episode', 'new_season', 'new_chapter', 'new_dlc', 'new_spinoff', 'new_sequel')
  ),
  title TEXT NOT NULL,
  message TEXT,
  media_type TEXT CHECK (media_type IN ('game', 'show', 'movie', 'anime', 'book', 'manga')),
  external_id TEXT,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  dedup_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 5. INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_catalog_seasons_show_id
  ON trackverse.catalog_seasons (show_id);
CREATE INDEX IF NOT EXISTS idx_catalog_episodes_show_id
  ON trackverse.catalog_episodes (show_id);
CREATE INDEX IF NOT EXISTS idx_catalog_episodes_season_id
  ON trackverse.catalog_episodes (season_id);
CREATE INDEX IF NOT EXISTS idx_catalog_chapters_book_id
  ON trackverse.catalog_chapters (book_id);
CREATE INDEX IF NOT EXISTS idx_catalog_dlcs_parent_game_id
  ON trackverse.catalog_dlcs (parent_game_id);
CREATE INDEX IF NOT EXISTS idx_media_relations_source
  ON trackverse.media_relations (source_type, source_external_id);
CREATE INDEX IF NOT EXISTS idx_media_relations_target
  ON trackverse.media_relations (target_external_id);
CREATE INDEX IF NOT EXISTS idx_friendships_requester_id
  ON trackverse.friendships (requester_id);
CREATE INDEX IF NOT EXISTS idx_friendships_receiver_id
  ON trackverse.friendships (receiver_id);
CREATE INDEX IF NOT EXISTS idx_user_media_items_user_id
  ON trackverse.user_media_items (user_id);
CREATE INDEX IF NOT EXISTS idx_user_episodes_user_show
  ON trackverse.user_episodes (user_id, show_id);
CREATE INDEX IF NOT EXISTS idx_user_chapters_user_book
  ON trackverse.user_chapters (user_id, book_id);
CREATE INDEX IF NOT EXISTS idx_user_dlcs_user_game
  ON trackverse.user_dlcs (user_id, game_id);
CREATE INDEX IF NOT EXISTS idx_user_notifications_user_unread
  ON trackverse.user_notifications (user_id, read, created_at DESC);

-- ============================================================================
-- 6. UPDATED_AT TRIGGERS (schema-local only)
-- ============================================================================
DROP TRIGGER IF EXISTS trg_profiles_updated_at ON trackverse.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON trackverse.profiles
  FOR EACH ROW EXECUTE FUNCTION trackverse.set_updated_at();

DROP TRIGGER IF EXISTS trg_user_media_items_updated_at ON trackverse.user_media_items;
CREATE TRIGGER trg_user_media_items_updated_at
  BEFORE UPDATE ON trackverse.user_media_items
  FOR EACH ROW EXECUTE FUNCTION trackverse.set_updated_at();

DROP TRIGGER IF EXISTS trg_user_episodes_updated_at ON trackverse.user_episodes;
CREATE TRIGGER trg_user_episodes_updated_at
  BEFORE UPDATE ON trackverse.user_episodes
  FOR EACH ROW EXECUTE FUNCTION trackverse.set_updated_at();

DROP TRIGGER IF EXISTS trg_user_dlcs_updated_at ON trackverse.user_dlcs;
CREATE TRIGGER trg_user_dlcs_updated_at
  BEFORE UPDATE ON trackverse.user_dlcs
  FOR EACH ROW EXECUTE FUNCTION trackverse.set_updated_at();

-- ============================================================================
-- 7. EXPLICIT TABLE PRIVILEGES
-- ============================================================================
-- Catalog tables: read-only for anon/authenticated, full access for service_role
REVOKE ALL ON
  trackverse.catalog_games,
  trackverse.catalog_shows,
  trackverse.catalog_movies,
  trackverse.catalog_books,
  trackverse.catalog_seasons,
  trackverse.catalog_episodes,
  trackverse.catalog_chapters,
  trackverse.catalog_dlcs,
  trackverse.media_relations
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON
  trackverse.catalog_games,
  trackverse.catalog_shows,
  trackverse.catalog_movies,
  trackverse.catalog_books,
  trackverse.catalog_seasons,
  trackverse.catalog_episodes,
  trackverse.catalog_chapters,
  trackverse.catalog_dlcs,
  trackverse.media_relations
TO anon, authenticated;

GRANT ALL ON
  trackverse.catalog_games,
  trackverse.catalog_shows,
  trackverse.catalog_movies,
  trackverse.catalog_books,
  trackverse.catalog_seasons,
  trackverse.catalog_episodes,
  trackverse.catalog_chapters,
  trackverse.catalog_dlcs,
  trackverse.media_relations
TO service_role;

-- User & social tables: authenticated only (scoped by RLS), full access for service_role
REVOKE ALL ON
  trackverse.profiles,
  trackverse.friendships,
  trackverse.user_media_items,
  trackverse.user_episodes,
  trackverse.user_chapters,
  trackverse.user_dlcs,
  trackverse.user_notifications
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  trackverse.profiles,
  trackverse.friendships,
  trackverse.user_media_items,
  trackverse.user_episodes,
  trackverse.user_chapters,
  trackverse.user_dlcs
TO authenticated;

-- Notifications are created server-side (service_role) and read/updated/deleted by owner
GRANT SELECT, UPDATE, DELETE ON trackverse.user_notifications TO authenticated;

GRANT ALL ON
  trackverse.profiles,
  trackverse.friendships,
  trackverse.user_media_items,
  trackverse.user_episodes,
  trackverse.user_chapters,
  trackverse.user_dlcs,
  trackverse.user_notifications
TO service_role;

-- ============================================================================
-- 8. ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE trackverse.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.catalog_games ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.catalog_shows ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.catalog_movies ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.catalog_books ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.catalog_seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.catalog_episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.catalog_chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.catalog_dlcs ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.media_relations ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.user_media_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.user_episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.user_chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.user_dlcs ENABLE ROW LEVEL SECURITY;
ALTER TABLE trackverse.user_notifications ENABLE ROW LEVEL SECURITY;

-- Catalog policies: public SELECT, service_role write
DO $$
DECLARE
  v_table TEXT;
  v_catalog_tables TEXT[] := ARRAY[
    'catalog_games',
    'catalog_shows',
    'catalog_movies',
    'catalog_books',
    'catalog_seasons',
    'catalog_episodes',
    'catalog_chapters',
    'catalog_dlcs',
    'media_relations'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_catalog_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Public read %1$s" ON trackverse.%1$I;', v_table);
    EXECUTE format('DROP POLICY IF EXISTS "Service role insert %1$s" ON trackverse.%1$I;', v_table);
    EXECUTE format('DROP POLICY IF EXISTS "Service role update %1$s" ON trackverse.%1$I;', v_table);
    EXECUTE format('DROP POLICY IF EXISTS "Service role delete %1$s" ON trackverse.%1$I;', v_table);

    EXECUTE format(
      'CREATE POLICY "Public read %1$s" ON trackverse.%1$I FOR SELECT USING (true);',
      v_table
    );
    EXECUTE format(
      'CREATE POLICY "Service role insert %1$s" ON trackverse.%1$I FOR INSERT TO service_role WITH CHECK (true);',
      v_table
    );
    EXECUTE format(
      'CREATE POLICY "Service role update %1$s" ON trackverse.%1$I FOR UPDATE TO service_role USING (true) WITH CHECK (true);',
      v_table
    );
    EXECUTE format(
      'CREATE POLICY "Service role delete %1$s" ON trackverse.%1$I FOR DELETE TO service_role USING (true);',
      v_table
    );
  END LOOP;
END;
$$;

-- Profiles policies (owner full CRUD; linked friends/requests readable by authenticated participants)
DROP POLICY IF EXISTS "Users can view own or linked profiles" ON trackverse.profiles;
CREATE POLICY "Users can view own or linked profiles"
  ON trackverse.profiles FOR SELECT
  TO authenticated
  USING (
    auth.uid() = id
    OR EXISTS (
      SELECT 1
      FROM trackverse.friendships f
      WHERE (f.requester_id = auth.uid() AND f.receiver_id = profiles.id)
         OR (f.receiver_id = auth.uid() AND f.requester_id = profiles.id)
    )
  );

DROP POLICY IF EXISTS "Users can insert own profile" ON trackverse.profiles;
CREATE POLICY "Users can insert own profile"
  ON trackverse.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON trackverse.profiles;
CREATE POLICY "Users can update own profile"
  ON trackverse.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can delete own profile" ON trackverse.profiles;
CREATE POLICY "Users can delete own profile"
  ON trackverse.profiles FOR DELETE
  TO authenticated
  USING (auth.uid() = id);

-- Friendships policies
DROP POLICY IF EXISTS "Users can view own friendships" ON trackverse.friendships;
CREATE POLICY "Users can view own friendships"
  ON trackverse.friendships FOR SELECT
  TO authenticated
  USING (auth.uid() = requester_id OR auth.uid() = receiver_id);

DROP POLICY IF EXISTS "Users can create friendship requests" ON trackverse.friendships;
CREATE POLICY "Users can create friendship requests"
  ON trackverse.friendships FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = requester_id AND status = 'pending');

DROP POLICY IF EXISTS "Receivers can update friendship status" ON trackverse.friendships;
CREATE POLICY "Receivers can update friendship status"
  ON trackverse.friendships FOR UPDATE
  TO authenticated
  USING (auth.uid() = receiver_id)
  WITH CHECK (auth.uid() = receiver_id);

DROP POLICY IF EXISTS "Participants can delete friendships" ON trackverse.friendships;
CREATE POLICY "Participants can delete friendships"
  ON trackverse.friendships FOR DELETE
  TO authenticated
  USING (auth.uid() = requester_id OR auth.uid() = receiver_id);

-- User tracking tables: strict auth.uid() = user_id CRUD policies
DO $$
DECLARE
  v_table TEXT;
  v_user_tables TEXT[] := ARRAY[
    'user_media_items',
    'user_episodes',
    'user_chapters',
    'user_dlcs'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_user_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Users can view own %1$s" ON trackverse.%1$I;', v_table);
    EXECUTE format('DROP POLICY IF EXISTS "Users can insert own %1$s" ON trackverse.%1$I;', v_table);
    EXECUTE format('DROP POLICY IF EXISTS "Users can update own %1$s" ON trackverse.%1$I;', v_table);
    EXECUTE format('DROP POLICY IF EXISTS "Users can delete own %1$s" ON trackverse.%1$I;', v_table);

    EXECUTE format(
      'CREATE POLICY "Users can view own %1$s" ON trackverse.%1$I FOR SELECT TO authenticated USING (auth.uid() = user_id);',
      v_table
    );
    EXECUTE format(
      'CREATE POLICY "Users can insert own %1$s" ON trackverse.%1$I FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);',
      v_table
    );
    EXECUTE format(
      'CREATE POLICY "Users can update own %1$s" ON trackverse.%1$I FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
      v_table
    );
    EXECUTE format(
      'CREATE POLICY "Users can delete own %1$s" ON trackverse.%1$I FOR DELETE TO authenticated USING (auth.uid() = user_id);',
      v_table
    );
  END LOOP;
END;
$$;

-- User notifications policies (insert restricted to service_role; owner can read, mark read, delete)
DROP POLICY IF EXISTS "Users can view own notifications" ON trackverse.user_notifications;
CREATE POLICY "Users can view own notifications"
  ON trackverse.user_notifications FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role can insert notifications" ON trackverse.user_notifications;
CREATE POLICY "Service role can insert notifications"
  ON trackverse.user_notifications FOR INSERT
  TO service_role
  WITH CHECK (true);

DROP POLICY IF EXISTS "Users can update own notifications" ON trackverse.user_notifications;
CREATE POLICY "Users can update own notifications"
  ON trackverse.user_notifications FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own notifications" ON trackverse.user_notifications;
CREATE POLICY "Users can delete own notifications"
  ON trackverse.user_notifications FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- ============================================================================
-- 9. UNIFIED IDEMPOTENT RPC: trackverse.track_new_item
-- ============================================================================
CREATE OR REPLACE FUNCTION trackverse.track_new_item(
  p_user_id UUID,
  p_type TEXT,
  p_external_id TEXT,
  p_title TEXT,
  p_cover_url TEXT DEFAULT NULL,
  p_creator TEXT DEFAULT NULL,
  p_total NUMERIC DEFAULT NULL,
  p_status TEXT DEFAULT 'pending',
  p_backdrop_url TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = trackverse, pg_temp
AS $$
DECLARE
  v_type TEXT := LOWER(BTRIM(COALESCE(p_type, '')));
  v_status TEXT := COALESCE(NULLIF(LOWER(BTRIM(COALESCE(p_status, ''))), ''), 'pending');
  v_total_nonzero NUMERIC := NULLIF(p_total, 0);
  v_catalog_id UUID;
  v_tracking_id UUID;
  v_is_new BOOLEAN := FALSE;
BEGIN
  -- Enforce caller identity unless executed by service_role
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
      RAISE EXCEPTION 'Unauthorized: cannot track items for another user'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_external_id IS NULL OR BTRIM(p_external_id) = '' THEN
    RAISE EXCEPTION 'p_external_id is required' USING ERRCODE = '22023';
  END IF;

  IF p_title IS NULL OR BTRIM(p_title) = '' THEN
    RAISE EXCEPTION 'p_title is required' USING ERRCODE = '22023';
  END IF;

  IF v_status NOT IN ('pending', 'watching', 'completed', 'dropped') THEN
    RAISE EXCEPTION 'Invalid status: %', p_status USING ERRCODE = '22023';
  END IF;

  -- 1. GAMES
  IF v_type = 'game' THEN
    INSERT INTO trackverse.catalog_games (
      external_id, title, cover_url, backdrop_url, description, developer, time_to_beat
    )
    VALUES (
      p_external_id, p_title, p_cover_url, p_backdrop_url, p_description, p_creator, v_total_nonzero
    )
    ON CONFLICT (external_id) DO UPDATE SET
      title = COALESCE(NULLIF(EXCLUDED.title, ''), trackverse.catalog_games.title),
      cover_url = COALESCE(EXCLUDED.cover_url, trackverse.catalog_games.cover_url),
      backdrop_url = COALESCE(EXCLUDED.backdrop_url, trackverse.catalog_games.backdrop_url),
      description = COALESCE(EXCLUDED.description, trackverse.catalog_games.description),
      developer = COALESCE(EXCLUDED.developer, trackverse.catalog_games.developer),
      time_to_beat = COALESCE(EXCLUDED.time_to_beat, trackverse.catalog_games.time_to_beat)
    RETURNING id INTO v_catalog_id;

    INSERT INTO trackverse.user_media_items (user_id, game_id, status)
    VALUES (p_user_id, v_catalog_id, v_status)
    ON CONFLICT (user_id, game_id) WHERE game_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_tracking_id;

    IF v_tracking_id IS NOT NULL THEN
      v_is_new := TRUE;
    ELSE
      SELECT id INTO v_tracking_id
      FROM trackverse.user_media_items
      WHERE user_id = p_user_id AND game_id = v_catalog_id;
    END IF;

  -- 2. SHOWS & ANIME
  ELSIF v_type IN ('show', 'anime') THEN
    INSERT INTO trackverse.catalog_shows (
      external_id, provider, title, cover_url, backdrop_url, description,
      network, total_episodes, is_anime
    )
    VALUES (
      p_external_id,
      CASE WHEN v_type = 'anime' THEN 'anilist' ELSE 'tmdb' END,
      p_title,
      p_cover_url,
      p_backdrop_url,
      p_description,
      p_creator,
      ROUND(v_total_nonzero)::INT,
      (v_type = 'anime')
    )
    ON CONFLICT (external_id) DO UPDATE SET
      provider = COALESCE(trackverse.catalog_shows.provider, EXCLUDED.provider),
      title = COALESCE(NULLIF(EXCLUDED.title, ''), trackverse.catalog_shows.title),
      cover_url = COALESCE(EXCLUDED.cover_url, trackverse.catalog_shows.cover_url),
      backdrop_url = COALESCE(EXCLUDED.backdrop_url, trackverse.catalog_shows.backdrop_url),
      description = COALESCE(EXCLUDED.description, trackverse.catalog_shows.description),
      network = COALESCE(EXCLUDED.network, trackverse.catalog_shows.network),
      total_episodes = COALESCE(EXCLUDED.total_episodes, trackverse.catalog_shows.total_episodes),
      is_anime = (trackverse.catalog_shows.is_anime OR EXCLUDED.is_anime)
    RETURNING id INTO v_catalog_id;

    INSERT INTO trackverse.user_media_items (user_id, show_id, status)
    VALUES (p_user_id, v_catalog_id, v_status)
    ON CONFLICT (user_id, show_id) WHERE show_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_tracking_id;

    IF v_tracking_id IS NOT NULL THEN
      v_is_new := TRUE;
    ELSE
      SELECT id INTO v_tracking_id
      FROM trackverse.user_media_items
      WHERE user_id = p_user_id AND show_id = v_catalog_id;
    END IF;

  -- 3. MOVIES
  ELSIF v_type = 'movie' THEN
    INSERT INTO trackverse.catalog_movies (
      external_id, title, overview, poster_path, backdrop_url, runtime
    )
    VALUES (
      p_external_id,
      p_title,
      p_description,
      p_cover_url,
      p_backdrop_url,
      ROUND(v_total_nonzero)::INT
    )
    ON CONFLICT (external_id) DO UPDATE SET
      title = COALESCE(NULLIF(EXCLUDED.title, ''), trackverse.catalog_movies.title),
      overview = COALESCE(EXCLUDED.overview, trackverse.catalog_movies.overview),
      poster_path = COALESCE(EXCLUDED.poster_path, trackverse.catalog_movies.poster_path),
      backdrop_url = COALESCE(EXCLUDED.backdrop_url, trackverse.catalog_movies.backdrop_url),
      runtime = COALESCE(EXCLUDED.runtime, trackverse.catalog_movies.runtime)
    RETURNING id INTO v_catalog_id;

    INSERT INTO trackverse.user_media_items (user_id, movie_id, status)
    VALUES (p_user_id, v_catalog_id, v_status)
    ON CONFLICT (user_id, movie_id) WHERE movie_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_tracking_id;

    IF v_tracking_id IS NOT NULL THEN
      v_is_new := TRUE;
    ELSE
      SELECT id INTO v_tracking_id
      FROM trackverse.user_media_items
      WHERE user_id = p_user_id AND movie_id = v_catalog_id;
    END IF;

  -- 4. BOOKS & MANGA
  ELSIF v_type IN ('book', 'manga') THEN
    INSERT INTO trackverse.catalog_books (
      external_id, provider, title, cover_url, backdrop_url, description,
      author, total_pages, total_chapters, type
    )
    VALUES (
      p_external_id,
      CASE
        WHEN v_type = 'manga' THEN 'anilist'
        WHEN p_external_id ILIKE 'ol-%' OR p_external_id ILIKE 'openlibrary-%' THEN 'open_library'
        ELSE 'google_books'
      END,
      p_title,
      p_cover_url,
      p_backdrop_url,
      p_description,
      p_creator,
      CASE WHEN v_type = 'book' THEN ROUND(v_total_nonzero)::INT ELSE NULL END,
      CASE WHEN v_type = 'manga' THEN ROUND(v_total_nonzero)::INT ELSE NULL END,
      v_type
    )
    ON CONFLICT (external_id) DO UPDATE SET
      provider = COALESCE(trackverse.catalog_books.provider, EXCLUDED.provider),
      title = COALESCE(NULLIF(EXCLUDED.title, ''), trackverse.catalog_books.title),
      cover_url = COALESCE(EXCLUDED.cover_url, trackverse.catalog_books.cover_url),
      backdrop_url = COALESCE(EXCLUDED.backdrop_url, trackverse.catalog_books.backdrop_url),
      description = COALESCE(EXCLUDED.description, trackverse.catalog_books.description),
      author = COALESCE(EXCLUDED.author, trackverse.catalog_books.author),
      total_pages = COALESCE(EXCLUDED.total_pages, trackverse.catalog_books.total_pages),
      total_chapters = COALESCE(EXCLUDED.total_chapters, trackverse.catalog_books.total_chapters),
      type = CASE
        WHEN EXCLUDED.type = 'manga' THEN 'manga'
        ELSE COALESCE(trackverse.catalog_books.type, EXCLUDED.type)
      END
    RETURNING id INTO v_catalog_id;

    INSERT INTO trackverse.user_media_items (user_id, book_id, status)
    VALUES (p_user_id, v_catalog_id, v_status)
    ON CONFLICT (user_id, book_id) WHERE book_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_tracking_id;

    IF v_tracking_id IS NOT NULL THEN
      v_is_new := TRUE;
    ELSE
      SELECT id INTO v_tracking_id
      FROM trackverse.user_media_items
      WHERE user_id = p_user_id AND book_id = v_catalog_id;
    END IF;

  ELSE
    RAISE EXCEPTION 'Invalid media type: %', p_type USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object(
    'success', TRUE,
    'tracking_id', v_tracking_id,
    'catalog_id', v_catalog_id,
    'is_new', v_is_new
  );
END;
$$;

REVOKE ALL ON FUNCTION trackverse.track_new_item(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION trackverse.track_new_item(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT
) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- 10. OPTIONAL DAILY SYNC CRON (pg_cron + pg_net + Supabase Vault)
-- ============================================================================
-- Uncomment after deploying the `sync-catalog-updates` Edge Function and
-- storing `project_url` and `service_role_key` in Supabase Vault.
--
-- CREATE EXTENSION IF NOT EXISTS pg_cron;
-- CREATE EXTENSION IF NOT EXISTS pg_net;
--
-- SELECT cron.schedule(
--   'trackverse-sync-catalog-updates-daily',
--   '0 4 * * *', -- daily at 04:00 UTC
--   $$
--   SELECT net.http_post(
--     url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url')
--            || '/functions/v1/sync-catalog-updates',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'service_role_key')
--     ),
--     body := jsonb_build_object('source', 'pg_cron', 'triggered_at', NOW())
--   );
--   $$
-- );
