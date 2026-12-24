CREATE TABLE public.bot_owners (
  user_id BIGINT PRIMARY KEY,
  role TEXT NOT NULL DEFAULT 'CO_OWNER',
  username TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.bot_owners TO service_role;
ALTER TABLE public.bot_owners ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.tg_groups (
  chat_id BIGINT PRIMARY KEY,
  title TEXT,
  username TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.tg_groups TO service_role;
ALTER TABLE public.tg_groups ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.group_members (
  chat_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  role TEXT NOT NULL DEFAULT 'MEMBER',
  first_name TEXT,
  username TEXT,
  warns INTEGER NOT NULL DEFAULT 0,
  muted_until TIMESTAMPTZ,
  reputation INTEGER NOT NULL DEFAULT 0,
  messages_count INTEGER NOT NULL DEFAULT 0,
  is_verified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_id, user_id)
);
GRANT ALL ON public.group_members TO service_role;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.group_settings (
  chat_id BIGINT PRIMARY KEY,
  antispam_enabled BOOLEAN NOT NULL DEFAULT true,
  antiflood_enabled BOOLEAN NOT NULL DEFAULT true,
  antilink_enabled BOOLEAN NOT NULL DEFAULT true,
  antiraid_enabled BOOLEAN NOT NULL DEFAULT true,
  captcha_enabled BOOLEAN NOT NULL DEFAULT true,
  flood_limit INTEGER NOT NULL DEFAULT 5,
  flood_window INTEGER NOT NULL DEFAULT 10,
  max_warns INTEGER NOT NULL DEFAULT 3,
  punish_action TEXT NOT NULL DEFAULT 'mute',
  mute_minutes INTEGER NOT NULL DEFAULT 60,
  welcome_text TEXT,
  rules_text TEXT,
  locks JSONB NOT NULL DEFAULT '{}'::jsonb,
  banned_words TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  game_enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.group_settings TO service_role;
ALTER TABLE public.group_settings ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.msg_activity (
  id BIGSERIAL PRIMARY KEY,
  chat_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  text_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_msg_activity_lookup ON public.msg_activity (chat_id, user_id, created_at DESC);
GRANT ALL ON public.msg_activity TO service_role;
ALTER TABLE public.msg_activity ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.security_events (
  id BIGSERIAL PRIMARY KEY,
  chat_id BIGINT NOT NULL,
  user_id BIGINT,
  kind TEXT NOT NULL,
  risk NUMERIC NOT NULL DEFAULT 0,
  detail TEXT,
  action_taken TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_security_events_chat ON public.security_events (chat_id, created_at DESC);
GRANT ALL ON public.security_events TO service_role;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.member_joins (
  id BIGSERIAL PRIMARY KEY,
  chat_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_member_joins_chat ON public.member_joins (chat_id, created_at DESC);
GRANT ALL ON public.member_joins TO service_role;
ALTER TABLE public.member_joins ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.pending_captcha (
  chat_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  answer INTEGER NOT NULL,
  message_id BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_id, user_id)
);
GRANT ALL ON public.pending_captcha TO service_role;
ALTER TABLE public.pending_captcha ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.media_queue (
  id BIGSERIAL PRIMARY KEY,
  chat_id BIGINT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  source_url TEXT,
  stream_url TEXT,
  duration_sec INTEGER,
  media_type TEXT NOT NULL DEFAULT 'audio',
  requested_by BIGINT,
  requested_by_name TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_media_queue_chat ON public.media_queue (chat_id, status, position);
GRANT ALL ON public.media_queue TO service_role;
ALTER TABLE public.media_queue ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.player_state (
  chat_id BIGINT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'idle',
  current_track_id BIGINT,
  volume INTEGER NOT NULL DEFAULT 60,
  repeat_mode TEXT NOT NULL DEFAULT 'off',
  shuffle BOOLEAN NOT NULL DEFAULT false,
  position_sec INTEGER NOT NULL DEFAULT 0,
  worker_seen_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.player_state TO service_role;
ALTER TABLE public.player_state ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.game_tokens (
  token TEXT PRIMARY KEY,
  chat_id BIGINT,
  user_id BIGINT NOT NULL,
  display_name TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.game_tokens TO service_role;
ALTER TABLE public.game_tokens ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.game_scores (
  id BIGSERIAL PRIMARY KEY,
  chat_id BIGINT,
  user_id BIGINT NOT NULL,
  display_name TEXT,
  score INTEGER NOT NULL DEFAULT 0,
  wave INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_game_scores_board ON public.game_scores (chat_id, score DESC);
GRANT ALL ON public.game_scores TO service_role;
ALTER TABLE public.game_scores ENABLE ROW LEVEL SECURITY;