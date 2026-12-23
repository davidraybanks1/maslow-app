SET lock_timeout = '5s';
ALTER TABLE public.journal ADD COLUMN IF NOT EXISTS anchor boolean NOT NULL DEFAULT false;
ALTER TABLE public.journal ADD COLUMN IF NOT EXISTS anchor_read_at timestamptz NULL;
ALTER TABLE public.journal ADD COLUMN IF NOT EXISTS source_note_id uuid NULL;
CREATE INDEX IF NOT EXISTS journal_anchor_idx ON public.journal (user_id) WHERE anchor;
CREATE UNIQUE INDEX IF NOT EXISTS journal_source_note_idx ON public.journal (source_note_id) WHERE source_note_id IS NOT NULL;
