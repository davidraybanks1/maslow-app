-- ============================================================
-- BLOOM SCROLL: a photo's own width and height
-- Additive only: two nullable integer columns, no defaults, no backfill, no
-- checks. Older iOS builds share this database and never read or write them.
--   image_w, image_h  the stored picture's size in pixels, written when a
--                     photo or screenshot is added, so Today's scroll can give
--                     it its own proportions before it loads. Null on every
--                     older row; the app measures those in the browser.
-- Written only by the owner (the journal_own policy covers every column).
-- ============================================================
SET lock_timeout = '5s';

ALTER TABLE public.journal
  ADD COLUMN IF NOT EXISTS image_w integer,
  ADD COLUMN IF NOT EXISTS image_h integer;
