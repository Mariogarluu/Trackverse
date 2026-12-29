-- Trackverse v6: Global original_title + alt_titles across all 4 catalog tables
-- Strictly isolated inside schema `trackverse` (never touch public.* or auth.users)

ALTER TABLE trackverse.catalog_games
    ADD COLUMN IF NOT EXISTS original_title TEXT,
    ADD COLUMN IF NOT EXISTS alt_titles TEXT[] NOT NULL DEFAULT '{}'::TEXT[];

ALTER TABLE trackverse.catalog_shows
    ADD COLUMN IF NOT EXISTS original_title TEXT,
    ADD COLUMN IF NOT EXISTS alt_titles TEXT[] NOT NULL DEFAULT '{}'::TEXT[];

ALTER TABLE trackverse.catalog_movies
    ADD COLUMN IF NOT EXISTS original_title TEXT,
    ADD COLUMN IF NOT EXISTS alt_titles TEXT[] NOT NULL DEFAULT '{}'::TEXT[];

ALTER TABLE trackverse.catalog_books
    ADD COLUMN IF NOT EXISTS original_title TEXT,
    ADD COLUMN IF NOT EXISTS alt_titles TEXT[] NOT NULL DEFAULT '{}'::TEXT[];

CREATE INDEX IF NOT EXISTS idx_catalog_games_alt_titles ON trackverse.catalog_games USING GIN (alt_titles);
CREATE INDEX IF NOT EXISTS idx_catalog_shows_alt_titles ON trackverse.catalog_shows USING GIN (alt_titles);
CREATE INDEX IF NOT EXISTS idx_catalog_movies_alt_titles ON trackverse.catalog_movies USING GIN (alt_titles);
CREATE INDEX IF NOT EXISTS idx_catalog_books_alt_titles ON trackverse.catalog_books USING GIN (alt_titles);

-- Seed known bilingual titles already in library
UPDATE trackverse.catalog_books
SET
    original_title = COALESCE(original_title, 'Dungeon Crawler Carl'),
    alt_titles = CASE
        WHEN 'Dungeon Crawler Carl' = ANY(alt_titles) THEN alt_titles
        ELSE array_append(alt_titles, 'Dungeon Crawler Carl')
    END
WHERE external_id = 'ol-OL46085792W';

UPDATE trackverse.catalog_movies
SET
    original_title = COALESCE(original_title, title),
    title = 'El pecado original de Takopi: Gracias, hasta mañana',
    alt_titles = ARRAY[
        '映画『タコピーの原罪 -ありがとう、また明日-』',
        'Takopii no Genzai: Arigatou, Mata Ashita',
        'Takopi''s Original Sin: Thank You, See You Tomorrow'
    ]
WHERE external_id = 'movie-1700953' AND title ~ '[\u3040-\u30ff\u4e00-\u9fff]';
