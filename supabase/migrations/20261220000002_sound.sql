-- ============================================================
-- SOUND ON THE SCROLL (Bloom Scroll, phase 14)
-- Additive only. Older builds ignore these columns and show a sound row
-- (journal.kind = 'sound') as an empty tile; nothing else changes for them.
--
-- journal.audio_path   the stored clip's PATH in the journal-audio bucket
--                      ({user_id}/{uuid}.wav), never a URL: the app signs it
--                      for a short time when the card is opened
-- journal.audio_ms     the clip's length, ms (at most 30000)
-- journal.audio_peaks  its waveform for the wall: about 48 integers, 0 to 100
--
-- Every clip is the app's own mono 16-bit 22,050 Hz WAV (at most 30 s,
-- about 1.3 MB), so the bucket takes only audio/wav, up to 3 MB.
-- The bucket is private. Each person may add, read and delete only inside
-- their own folder, the same rule as the note images: the first folder of
-- the object's name is their user id.
-- ============================================================

SET lock_timeout = '5s';

ALTER TABLE public.journal
  ADD COLUMN IF NOT EXISTS audio_path text,
  ADD COLUMN IF NOT EXISTS audio_ms integer,
  ADD COLUMN IF NOT EXISTS audio_peaks jsonb;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('journal-audio', 'journal-audio', false, 3145728, ARRAY['audio/wav'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "journal-audio owner insert" ON storage.objects;
CREATE POLICY "journal-audio owner insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'journal-audio' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "journal-audio owner read" ON storage.objects;
CREATE POLICY "journal-audio owner read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'journal-audio' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "journal-audio owner delete" ON storage.objects;
CREATE POLICY "journal-audio owner delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'journal-audio' AND (storage.foldername(name))[1] = auth.uid()::text);
