-- Phase 15d: the inspo tag replaces the "today" tag.
--
-- A thing is inspo when on_today is true (inspo, on today) or inspo_need is
-- set (inspo with that need: a need id, built in or the person's own
-- c_xxxxxxxx). The app keeps the two exclusive: setting one clears the other.
-- on_today is unchanged and still drives the Today wall and older builds;
-- older builds ignore inspo_need.
--
-- note_deck (notes to self) is on the Today wall but has no on_today-style
-- flag (an active note is one with archived_at null), so it gets nothing.
--
-- Additive and nullable only: until it has been run the app reads without
-- the column and saves as before.

SET lock_timeout = '5s';

ALTER TABLE public.journal
  ADD COLUMN IF NOT EXISTS inspo_need text;
