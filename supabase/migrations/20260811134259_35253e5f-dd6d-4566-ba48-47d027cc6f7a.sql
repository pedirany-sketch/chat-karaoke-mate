ALTER TABLE public.group_settings
  ADD COLUMN IF NOT EXISTS coop_mode boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS strict_mode boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ai_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ai_threshold numeric NOT NULL DEFAULT 0.75,
  ADD COLUMN IF NOT EXISTS night_mode boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS service_clean boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS dj_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS max_queue integer NOT NULL DEFAULT 50;

ALTER TABLE public.player_state
  ADD COLUMN IF NOT EXISTS eq_preset text NOT NULL DEFAULT 'flat',
  ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'neon',
  ADD COLUMN IF NOT EXISTS bass integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS speed numeric NOT NULL DEFAULT 1.0,
  ADD COLUMN IF NOT EXISTS vc_muted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS panel_message_id bigint;

ALTER TABLE public.group_members
  ADD COLUMN IF NOT EXISTS vc_warns integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.vc_actions (
  id bigserial PRIMARY KEY,
  chat_id bigint NOT NULL,
  action text NOT NULL,
  target_user_id bigint,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.vc_actions TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.vc_actions_id_seq TO service_role;
ALTER TABLE public.vc_actions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_vc_actions_pending ON public.vc_actions (chat_id, status, created_at);