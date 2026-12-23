-- ============================================================
-- BLOOM SCROLL: notes to self become anchors (phase 26)
-- Run after 20261223000001_journal_anchors.sql.
--
-- A SNAPSHOT. This copies each note_deck card into the journal once, as it
-- is when this runs. Changes made to notes in older builds (App Store 1.0.1,
-- TestFlight) after this has run do not carry over, and nothing here writes
-- back to note_deck: the table and its rows are left exactly as they are.
--
-- Each card with words or a picture becomes one journal row:
--   kind         'photo' when the card has a picture, otherwise 'quote'
--                (what src/lib/capture.js writes for a quote bloom)
--   entry        the card's words ('' when it has none); a quote and a
--                photo both keep their words in entry, as capture does
--   image_url, tile_bg, marks   as on the card
--   created_at   the card's own; date_key its UTC date (YYYY-MM-DD), as for
--                other rows with no better source
--   on_today     false
--   anchor       true for the active deck (archived_at null); the saved-for-
--                later library comes over as plain blooms
--   source_note_id  the card's id, so running this again copies nothing twice
-- ============================================================
SET lock_timeout = '5s';

INSERT INTO public.journal
  (user_id, created_at, date_key, kind, entry, image_url, tile_bg, marks, on_today, anchor, source_note_id)
SELECT
  n.user_id,
  n.created_at,
  -- a date, assigned to date_key: reads as YYYY-MM-DD under the ISO DateStyle
  (n.created_at AT TIME ZONE 'UTC')::date,
  CASE WHEN n.image_url IS NOT NULL AND btrim(n.image_url) <> '' THEN 'photo' ELSE 'quote' END,
  -- the words untrimmed, so the marks' character offsets still line up
  CASE WHEN n.text IS NOT NULL AND btrim(n.text) <> '' THEN n.text ELSE '' END,
  NULLIF(btrim(n.image_url), ''),
  n.tile_bg,
  n.marks,
  false,
  (n.archived_at IS NULL),
  n.id
FROM public.note_deck n
WHERE (n.text IS NOT NULL AND btrim(n.text) <> '')
   OR (n.image_url IS NOT NULL AND btrim(n.image_url) <> '')
ON CONFLICT (source_note_id) WHERE source_note_id IS NOT NULL DO NOTHING;
