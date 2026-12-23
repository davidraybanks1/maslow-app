-- ============================================================
-- BLOOM SCROLL: the journal kind check learns 'sound' (phase 30a)
-- Run after 20261223000002_notes_to_anchors.sql.
--
-- Sound blooms (phase 14) are journal rows with kind 'sound', but the kind
-- check from 20261218000001 was never widened, so every sound insert was
-- refused. This only adds a value to the list: rows and builds that do not
-- know about sound (App Store 1.0.1, TestFlight) are unaffected.
--
-- Also gives the note_deck trigger function a fixed search_path.
-- Safe to run twice.
-- ============================================================

SET lock_timeout = '5s';

-- the kind check from 20261218000001 never learned 'sound' (phase 14):
-- every sound insert was rejected. Widening only; older builds are unaffected.
ALTER TABLE public.journal DROP CONSTRAINT IF EXISTS journal_kind_valid;
ALTER TABLE public.journal ADD CONSTRAINT journal_kind_valid
  CHECK (kind IS NULL OR kind = ANY (ARRAY['entry', 'photo', 'screenshot', 'link', 'quote', 'sound'])) NOT VALID;

-- the security advisor's note: this trigger function had no fixed search_path
ALTER FUNCTION public.enforce_note_deck_min() SET search_path = public;
