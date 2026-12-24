ALTER TABLE public.tg_groups ADD COLUMN voice_worker_id text;
COMMENT ON COLUMN public.tg_groups.voice_worker_id IS 'Optional dedicated voice worker ID; null allows any worker holding the stream lease';
CREATE INDEX tg_groups_voice_worker_id_idx ON public.tg_groups(voice_worker_id);