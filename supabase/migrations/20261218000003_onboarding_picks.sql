-- ============================================================
-- BLOOM SCROLL C: the pictures a person swiped through in onboarding
-- Additive only: older iOS builds share this database and never read or write
-- this column. It is nullable with no default, and the check is NOT VALID, so
-- no existing row is ever rechecked.
--   users.onboarding_picks
--     { v: 1, deck: text, outcome: 'looks_right' | 'changed', at: timestamptz,
--       cards: [{ id, need, said: 'yes' | 'no', mode: text | null }] }
--   Written once, at sign-up, only when the person used the picture deck (the
--   "pick from a list" path leaves it null). The canvas itself is still saved
--   to users.canvas exactly as before; this only records the swipes it came
--   from. Written only by the owner (the users row policy covers every column).
-- Run after 20261218000002_bloom_mandala_rewrites.sql.
-- ============================================================
SET lock_timeout = '5s';

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS onboarding_picks jsonb;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_onboarding_picks_shape;
ALTER TABLE public.users ADD CONSTRAINT users_onboarding_picks_shape
  CHECK (onboarding_picks IS NULL OR (jsonb_typeof(onboarding_picks) = 'object' AND pg_column_size(onboarding_picks) <= 32768)) NOT VALID;
