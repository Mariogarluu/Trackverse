-- Trackverse: book metadata enrichment columns (isolated schema `trackverse`)
ALTER TABLE trackverse.catalog_books
    ADD COLUMN IF NOT EXISTS isbn TEXT,
    ADD COLUMN IF NOT EXISTS publisher TEXT,
    ADD COLUMN IF NOT EXISTS publish_year INTEGER,
    ADD COLUMN IF NOT EXISTS genres TEXT[] DEFAULT '{}'::TEXT[];

CREATE INDEX IF NOT EXISTS idx_catalog_books_isbn
    ON trackverse.catalog_books (isbn)
    WHERE isbn IS NOT NULL;
