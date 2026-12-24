ALTER TABLE public.tg_groups
  ADD COLUMN IF NOT EXISTS assistant_id bigint,
  ADD COLUMN IF NOT EXISTS assistant_status text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS assistant_error text,
  ADD COLUMN IF NOT EXISTS assistant_at timestamptz;