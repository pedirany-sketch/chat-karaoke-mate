CREATE TABLE IF NOT EXISTS public.distributed_locks (
  lock_key text PRIMARY KEY,
  owner text NOT NULL,
  bot_id text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  acquired_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

GRANT ALL ON public.distributed_locks TO service_role;
ALTER TABLE public.distributed_locks ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.acquire_lock(
  p_key text, p_owner text, p_ttl_ms integer, p_bot_id text DEFAULT NULL, p_meta jsonb DEFAULT '{}'::jsonb
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expires timestamptz := now() + make_interval(secs => p_ttl_ms / 1000.0);
BEGIN
  INSERT INTO public.distributed_locks (lock_key, owner, bot_id, meta, acquired_at, expires_at)
  VALUES (p_key, p_owner, p_bot_id, p_meta, now(), v_expires)
  ON CONFLICT (lock_key) DO UPDATE
    SET owner = EXCLUDED.owner,
        bot_id = EXCLUDED.bot_id,
        meta = EXCLUDED.meta,
        acquired_at = now(),
        expires_at = EXCLUDED.expires_at
    WHERE public.distributed_locks.expires_at < now()
       OR public.distributed_locks.owner = EXCLUDED.owner;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.renew_lock(p_key text, p_owner text, p_ttl_ms integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.distributed_locks
     SET expires_at = now() + make_interval(secs => p_ttl_ms / 1000.0)
   WHERE lock_key = p_key AND owner = p_owner;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_lock(p_key text, p_owner text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.distributed_locks WHERE lock_key = p_key AND owner = p_owner;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.acquire_lock(text, text, integer, text, jsonb) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.renew_lock(text, text, integer) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_lock(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.acquire_lock(text, text, integer, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.renew_lock(text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_lock(text, text) TO service_role;