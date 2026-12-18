-- ============================================================
-- BLOOM SCROLL B: the mandala and rewrites
-- Additive only: older iOS builds share this database and never touch these.
--   users.mandala  { middle: text, history: [{ text, at }], bench: [need ids] }
--                  The ring order itself is derived from the canvas; only the
--                  person's middle, its history and the needs they set on the
--                  bench are stored. Their words: nothing is suggested.
--   rewrites       what the person wrote about the things they pinned to a need
--                  (need_id null = the middle), boiled down to one line.
-- Run after 20261218000001_bloom_journal.sql.
-- ============================================================
SET lock_timeout = '5s';

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS mandala jsonb DEFAULT '{}'::jsonb;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_mandala_shape;
ALTER TABLE public.users ADD CONSTRAINT users_mandala_shape
  CHECK (mandala IS NULL OR (jsonb_typeof(mandala) = 'object' AND pg_column_size(mandala) <= 65536)) NOT VALID;

CREATE TABLE IF NOT EXISTS public.rewrites (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  need_id         text,
  pinned_item_ids uuid[] NOT NULL DEFAULT '{}',
  body            text,
  one_line        text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rewrites_pins_max   CHECK (cardinality(pinned_item_ids) <= 5),
  CONSTRAINT rewrites_body_len   CHECK (body IS NULL OR char_length(body) <= 20000),
  CONSTRAINT rewrites_line_len   CHECK (one_line IS NULL OR char_length(one_line) <= 300),
  CONSTRAINT rewrites_need_len   CHECK (need_id IS NULL OR char_length(need_id) <= 64)
);

CREATE INDEX IF NOT EXISTS rewrites_user_need_idx ON public.rewrites (user_id, need_id, created_at DESC);

-- Each person reads and writes only their own rewrites, as with journal_own.
ALTER TABLE public.rewrites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rewrites_own ON public.rewrites;
CREATE POLICY rewrites_own ON public.rewrites
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

REVOKE ALL ON public.rewrites FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rewrites TO authenticated;

-- Deleting an account also deletes its rewrites (same function as before, one
-- line added; the delete-account edge function calls it unchanged).
CREATE OR REPLACE FUNCTION public.purge_user_data(p_user_id uuid)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public
AS $$
BEGIN
  PERFORM set_config('app.bypass_deck_min', 'on', true);

  DELETE FROM debriefs         WHERE user_id = p_user_id;
  DELETE FROM debrief_types    WHERE user_id = p_user_id;
  DELETE FROM custom_tags      WHERE user_id = p_user_id;
  DELETE FROM moods            WHERE user_id = p_user_id;
  DELETE FROM checkins         WHERE user_id = p_user_id;
  DELETE FROM rewrites         WHERE user_id = p_user_id;
  DELETE FROM journal          WHERE user_id = p_user_id;
  DELETE FROM journal_backup   WHERE user_id = p_user_id;
  DELETE FROM practice_merges  WHERE user_id = p_user_id;
  DELETE FROM practices        WHERE user_id = p_user_id;
  DELETE FROM weekly_reviews   WHERE user_id = p_user_id;
  DELETE FROM intentions       WHERE user_id = p_user_id;
  DELETE FROM feelings         WHERE user_id = p_user_id;
  DELETE FROM note_deck        WHERE user_id = p_user_id;
  DELETE FROM users            WHERE id      = p_user_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_user_data(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.purge_user_data(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.purge_user_data(uuid) FROM authenticated;
GRANT  EXECUTE ON FUNCTION public.purge_user_data(uuid) TO service_role;
