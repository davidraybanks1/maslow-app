-- ============================================================
-- BLOOM SCROLL A: what a captured thing is, how it is seen, and "today"
-- Additive only: older iOS builds share this database and never read or write
-- these columns. Every new column is nullable or has a default, and every
-- check is NOT VALID, so no existing row is ever rechecked.
--   kind        what was captured: null (an entry, as now) | photo | screenshot
--               | link | quote
--   lens        how the person sees it: calm | confident | curious
--   on_today    the person's own "today" tag (the red dot); Today's
--               "kept for today" lists these
--   link_url    a link's address (a pointer only: no article text is stored)
--   link_title  the person's own line for a link. A link's preview image, if
--               they choose one, reuses image_url.
--   overlay     text and marks drawn on a photo, as data; the photo itself is
--               never changed:
--               { texts: [{ text, style, size, color, x, y }],
--                 marks: [{ type, color, rect: { x, y, w, h } }] }
-- Written only by the owner (the journal_own policy covers every column).
-- ============================================================
SET lock_timeout = '5s';

ALTER TABLE public.journal
  ADD COLUMN IF NOT EXISTS kind text,
  ADD COLUMN IF NOT EXISTS lens text,
  ADD COLUMN IF NOT EXISTS on_today boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS link_url text,
  ADD COLUMN IF NOT EXISTS link_title text,
  ADD COLUMN IF NOT EXISTS overlay jsonb;

ALTER TABLE public.journal DROP CONSTRAINT IF EXISTS journal_kind_valid;
ALTER TABLE public.journal ADD CONSTRAINT journal_kind_valid
  CHECK (kind IS NULL OR kind IN ('entry','photo','screenshot','link','quote')) NOT VALID;

ALTER TABLE public.journal DROP CONSTRAINT IF EXISTS journal_lens_valid;
ALTER TABLE public.journal ADD CONSTRAINT journal_lens_valid
  CHECK (lens IS NULL OR lens IN ('calm','confident','curious')) NOT VALID;

ALTER TABLE public.journal DROP CONSTRAINT IF EXISTS journal_link_url_len;
ALTER TABLE public.journal ADD CONSTRAINT journal_link_url_len
  CHECK (link_url IS NULL OR char_length(link_url) <= 2048) NOT VALID;

ALTER TABLE public.journal DROP CONSTRAINT IF EXISTS journal_link_title_len;
ALTER TABLE public.journal ADD CONSTRAINT journal_link_title_len
  CHECK (link_title IS NULL OR char_length(link_title) <= 300) NOT VALID;

ALTER TABLE public.journal DROP CONSTRAINT IF EXISTS journal_overlay_shape;
ALTER TABLE public.journal ADD CONSTRAINT journal_overlay_shape
  CHECK (overlay IS NULL OR (jsonb_typeof(overlay) = 'object' AND pg_column_size(overlay) <= 65536)) NOT VALID;

CREATE INDEX IF NOT EXISTS journal_user_on_today_idx ON public.journal (user_id, on_today);
CREATE INDEX IF NOT EXISTS journal_user_need_idx ON public.journal (user_id, need_id);
