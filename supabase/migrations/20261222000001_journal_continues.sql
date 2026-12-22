SET lock_timeout = '5s';
ALTER TABLE public.journal
  ADD COLUMN IF NOT EXISTS continues_id uuid NULL REFERENCES public.journal(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS journal_continues_idx ON public.journal (continues_id) WHERE continues_id IS NOT NULL;
