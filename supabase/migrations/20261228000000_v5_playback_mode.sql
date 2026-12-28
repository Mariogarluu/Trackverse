-- Trackverse v5: playback_mode for sequential vs episodic/random series
-- Isolated strictly inside schema `trackverse` (never touch public.* or auth.users)

ALTER TABLE trackverse.user_media_items
    ADD COLUMN IF NOT EXISTS playback_mode TEXT NOT NULL DEFAULT 'sequential'
    CHECK (playback_mode IN ('sequential', 'random'));

CREATE INDEX IF NOT EXISTS idx_user_media_items_playback_mode
    ON trackverse.user_media_items (user_id, playback_mode)
    WHERE playback_mode = 'random';

COMMENT ON COLUMN trackverse.user_media_items.playback_mode IS
    'sequential = correlativa (siguiente episodio), random = episódica/autoconclusiva (episodio aleatorio)';
