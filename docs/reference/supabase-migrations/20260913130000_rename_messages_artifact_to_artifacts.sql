-- Kolom di-rename dari artifact (objek tunggal) ke artifacts (array) supaya
-- satu pesan bisa punya lebih dari satu artifact non-terminal sekaligus
-- (table+diagram, dst); tipe terminal (clarify/action) tetap cuma 1 per pesan
-- tapi disimpan sebagai array 1 elemen juga demi konsistensi bentuk kolom.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages'
      AND column_name = 'artifact'
  ) THEN
    ALTER TABLE public.messages RENAME COLUMN artifact TO artifacts;
  END IF;
END $$;

UPDATE public.messages
SET artifacts = jsonb_build_array(artifacts)
WHERE artifacts IS NOT NULL
  AND jsonb_typeof(artifacts) <> 'array';

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_artifacts_is_array;
ALTER TABLE public.messages
  ADD CONSTRAINT messages_artifacts_is_array
  CHECK (artifacts IS NULL OR jsonb_typeof(artifacts) = 'array');
