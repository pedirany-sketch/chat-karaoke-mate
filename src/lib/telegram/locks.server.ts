// Distributed locks — the two bots (pedi / pedi-music) and the external voice
// worker all act on the same chat. Without a lock they can start, skip or stop
// the same track at the same time and corrupt the voice stream.
//
// Backed by public.distributed_locks + the atomic acquire/renew/release
// functions, so it works across isolated serverless invocations.

import { db } from "./db.server";

export type LockHandle = { key: string; owner: string };

function randomOwner(prefix: string) {
  return `${prefix}:${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/** Lock keys — keep them here so nobody invents a colliding name. */
export const lockKeys = {
  /** Serializes every player mutation for one chat (both bots share it). */
  player: (chatId: number) => `player:${chatId}`,
  /** Held by the voice worker that owns the actual stream of a chat. */
  stream: (chatId: number) => `stream:${chatId}`,
  /** Serializes handling of one Telegram update across retries/bots. */
  update: (chatId: number, updateId: number) => `update:${chatId}:${updateId}`,
};

export async function acquireLock(
  key: string,
  options: { ttlMs?: number; owner?: string; botId?: string; meta?: Record<string, unknown> } = {},
): Promise<LockHandle | null> {
  const owner = options.owner ?? randomOwner(options.botId ?? "app");
  const { data, error } = await db().rpc("acquire_lock", {
    p_key: key,
    p_owner: owner,
    p_ttl_ms: options.ttlMs ?? 15_000,
    p_bot_id: options.botId ?? null,
    p_meta: options.meta ?? {},
  });
  if (error) {
    console.error("[lock] acquire failed", key, error.message);
    return null;
  }
  return data === true ? { key, owner } : null;
}

export async function renewLock(handle: LockHandle, ttlMs = 15_000) {
  const { data } = await db().rpc("renew_lock", {
    p_key: handle.key,
    p_owner: handle.owner,
    p_ttl_ms: ttlMs,
  });
  return data === true;
}

export async function releaseLock(handle: LockHandle) {
  await db().rpc("release_lock", { p_key: handle.key, p_owner: handle.owner });
}

/**
 * Run `fn` while holding `key`. Waits up to `waitMs` for a busy lock; returns
 * `{ ran: false }` when the lock could not be taken so callers can tell the
 * user "another bot is doing this right now" instead of double-acting.
 */
export async function withLock<T>(
  key: string,
  fn: () => Promise<T>,
  options: { ttlMs?: number; waitMs?: number; botId?: string } = {},
): Promise<{ ran: true; value: T } | { ran: false; value?: undefined }> {
  const ttlMs = options.ttlMs ?? 15_000;
  const waitMs = options.waitMs ?? 4_000;
  const deadline = Date.now() + waitMs;

  let handle = await acquireLock(key, { ttlMs, ...(options.botId ? { botId: options.botId } : {}) });
  while (!handle && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 150));
    handle = await acquireLock(key, {
      ttlMs,
      ...(options.botId ? { botId: options.botId } : {}),
    });
  }
  if (!handle) return { ran: false };

  const keepAlive = setInterval(() => void renewLock(handle!, ttlMs), Math.max(2000, ttlMs / 2));
  try {
    return { ran: true, value: await fn() };
  } finally {
    clearInterval(keepAlive);
    await releaseLock(handle);
  }
}

/**
 * Stream ownership for the voice worker: a worker may only drive the chat it
 * currently leases. Any other worker gets `false` until the lease expires.
 */
export async function claimStream(chatId: number, workerId: string, ttlMs = 30_000) {
  const handle = await acquireLock(lockKeys.stream(chatId), {
    owner: `worker:${workerId}`,
    ttlMs,
    meta: { worker: workerId },
  });
  return handle !== null;
}

export async function releaseStream(chatId: number, workerId: string) {
  await releaseLock({ key: lockKeys.stream(chatId), owner: `worker:${workerId}` });
}

/** Who currently owns a lock (for panels / diagnostics). */
export async function lockOwner(key: string): Promise<string | null> {
  const { data } = await db()
    .from("distributed_locks")
    .select("owner, expires_at")
    .eq("lock_key", key)
    .maybeSingle();
  if (!data) return null;
  return new Date(data.expires_at).getTime() > Date.now() ? (data.owner as string) : null;
}