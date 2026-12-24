ALTER TABLE public.group_settings
  ADD COLUMN IF NOT EXISTS memory_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS memory_ttl_days integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS persona text NOT NULL DEFAULT 'boy';

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id bigserial PRIMARY KEY,
  scope text NOT NULL CHECK (scope IN ('chat','user')),
  scope_id bigint NOT NULL,
  plan text NOT NULL DEFAULT 'premium',
  expires_at timestamptz NOT NULL,
  source text NOT NULL DEFAULT 'stars',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scope, scope_id)
);
GRANT ALL ON public.subscriptions TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.subscriptions_id_seq TO service_role;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.star_payments (
  id bigserial PRIMARY KEY,
  telegram_payment_charge_id text NOT NULL UNIQUE,
  user_id bigint NOT NULL,
  chat_id bigint,
  amount integer NOT NULL,
  plan text NOT NULL,
  payload text NOT NULL,
  refunded boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.star_payments TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.star_payments_id_seq TO service_role;
ALTER TABLE public.star_payments ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.usage_counters (
  scope_id bigint NOT NULL,
  feature text NOT NULL,
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (scope_id, feature, day)
);
GRANT ALL ON public.usage_counters TO service_role;
ALTER TABLE public.usage_counters ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.chat_memory (
  id bigserial PRIMARY KEY,
  chat_id bigint NOT NULL,
  user_id bigint,
  key text NOT NULL,
  value text NOT NULL,
  source text NOT NULL DEFAULT 'manual',
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chat_id, user_id, key)
);
GRANT ALL ON public.chat_memory TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.chat_memory_id_seq TO service_role;
ALTER TABLE public.chat_memory ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_chat_memory_chat ON public.chat_memory (chat_id);

CREATE TABLE IF NOT EXISTS public.game_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL DEFAULT 'versus',
  chat_id bigint,
  seed integer NOT NULL,
  status text NOT NULL DEFAULT 'open',
  host_user_id bigint NOT NULL,
  host_name text,
  host_score integer,
  guest_user_id bigint,
  guest_name text,
  guest_score integer,
  winner_user_id bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  ended_at timestamptz
);
GRANT ALL ON public.game_matches TO service_role;
ALTER TABLE public.game_matches ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_game_matches_status ON public.game_matches (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.player_profiles (
  user_id bigint PRIMARY KEY,
  display_name text,
  xp integer NOT NULL DEFAULT 0,
  level integer NOT NULL DEFAULT 1,
  wins integer NOT NULL DEFAULT 0,
  losses integer NOT NULL DEFAULT 0,
  matches integer NOT NULL DEFAULT 0,
  skin text NOT NULL DEFAULT 'classic',
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.player_profiles TO service_role;
ALTER TABLE public.player_profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.bot_registrations (
  bot_id text PRIMARY KEY,
  username text,
  webhook_set_at timestamptz,
  last_update_at timestamptz,
  updates_count bigint NOT NULL DEFAULT 0
);
GRANT ALL ON public.bot_registrations TO service_role;
ALTER TABLE public.bot_registrations ENABLE ROW LEVEL SECURITY;