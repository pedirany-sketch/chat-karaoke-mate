ALTER TABLE public.bot_registrations
  ADD COLUMN IF NOT EXISTS bot_token text,
  ADD COLUMN IF NOT EXISTS token_set_at timestamptz,
  ADD COLUMN IF NOT EXISTS token_by text;

ALTER TABLE public.bot_registrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bot_registrations FROM anon, authenticated;
GRANT ALL ON public.bot_registrations TO service_role;