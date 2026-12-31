-- ============================================================
-- BLOOM SCROLL: thorns (phase 52a)
-- Additive only: older builds (App Store 1.0.1, TestFlight) share this
-- database and never read any of it.
--   users.thorns_on  whether this account has thorns at all. false for
--                    everyone until it is switched on for them.
--   thorns           a thought that is hard on the person who wrote it, and
--                    what they found when they looked at it. The phone makes
--                    the id and sends the whole row each time (an upsert).
--   beliefs          what the person says some of their thorns have in
--                    common. A thorn is under one belief at most.
-- These are the most private words in the app. Nothing here is read by
-- anyone but the person: no view, no function, no trigger touches them.
-- Deleting an account deletes both through the foreign key on users(id),
-- so purge_user_data is unchanged.
-- Run after 20261224000001_journal_kind_sound.sql.
-- ============================================================
SET lock_timeout = '5s';

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS thorns_on boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.beliefs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  words       text NOT NULL,
  noticed     jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{ id, text, date_key }]
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT beliefs_words_len CHECK (char_length(words) BETWEEN 1 AND 500),
  CONSTRAINT beliefs_noticed_shape CHECK (jsonb_typeof(noticed) = 'array' AND pg_column_size(noticed) <= 65536)
);

CREATE TABLE IF NOT EXISTS public.thorns (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  date_key     text NOT NULL,
  slot         text,
  thought      text NOT NULL,
  situation    text,
  feelings     text[] NOT NULL DEFAULT '{}',
  true_before  smallint,
  facts_for    jsonb NOT NULL DEFAULT '[]'::jsonb,  -- [{ id, text }]
  facts_other  jsonb NOT NULL DEFAULT '[]'::jsonb,
  habits       text[] NOT NULL DEFAULT '{}',
  fairer       text,
  fairer_true  smallint,
  true_after   smallint,
  need_id      text,
  custom       text,
  rose_id      uuid REFERENCES public.journal(id) ON DELETE SET NULL,
  belief_id    uuid REFERENCES public.beliefs(id) ON DELETE SET NULL,
  looked_at    timestamptz,                          -- when "done" was pressed
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT thorns_thought_len CHECK (char_length(thought) BETWEEN 1 AND 5000),
  CONSTRAINT thorns_text_len CHECK (coalesce(char_length(situation),0) <= 2000 AND coalesce(char_length(fairer),0) <= 2000),
  CONSTRAINT thorns_true_range CHECK (coalesce(true_before,0) BETWEEN 0 AND 10 AND coalesce(fairer_true,0) BETWEEN 0 AND 10 AND coalesce(true_after,0) BETWEEN 0 AND 10),
  CONSTRAINT thorns_lists CHECK (cardinality(feelings) <= 12 AND cardinality(habits) <= 12),
  CONSTRAINT thorns_facts_shape CHECK (jsonb_typeof(facts_for) = 'array' AND jsonb_typeof(facts_other) = 'array' AND pg_column_size(facts_for) <= 65536 AND pg_column_size(facts_other) <= 65536)
);

CREATE INDEX IF NOT EXISTS thorns_user_idx ON public.thorns (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS thorns_rose_idx ON public.thorns (rose_id) WHERE rose_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS thorns_belief_idx ON public.thorns (belief_id) WHERE belief_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS beliefs_user_idx ON public.beliefs (user_id, created_at DESC);

-- Each person reads and writes only their own, as with rewrites_own
-- (20261218000002).
ALTER TABLE public.beliefs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS beliefs_own ON public.beliefs;
CREATE POLICY beliefs_own ON public.beliefs
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

REVOKE ALL ON public.beliefs FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.beliefs TO authenticated;

ALTER TABLE public.thorns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS thorns_own ON public.thorns;
CREATE POLICY thorns_own ON public.thorns
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

REVOKE ALL ON public.thorns FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.thorns TO authenticated;
