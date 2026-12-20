-- ============================================================
-- BLOOM SCROLL: words, styled by the person
-- Additive only: nullable columns, no defaults, no backfill, no checks. Older
-- iOS builds share this database and never read or write them. Null keeps
-- every existing row looking exactly as it does now.
--   tile_bg  the background a words tile sits on, a palette key:
--            'white' | 'pink' | 'blue' | 'gold' | 'sage' | 'green' | 'ink'
--            (null: an entry on white, a quote on ink, a note on its field)
--   marks    the person's marks on their words, a JSON array of
--            { "s": start, "e": end, "k": "marker" | "underline" | "box",
--              "t": the marked words } (character offsets into the words).
--            The app skips a mark whose words no longer match. journal.overlay
--            is not reused: it holds positions on a picture, not word ranges.
-- Each table's existing row policies cover the new columns as they are.
-- ============================================================
SET lock_timeout = '5s';

ALTER TABLE public.journal
  ADD COLUMN IF NOT EXISTS tile_bg text,
  ADD COLUMN IF NOT EXISTS marks jsonb;

ALTER TABLE public.note_deck
  ADD COLUMN IF NOT EXISTS tile_bg text,
  ADD COLUMN IF NOT EXISTS marks jsonb;
