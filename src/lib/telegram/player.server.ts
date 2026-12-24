// Media player engine: persistent queue + transport state machine.
// The bot owns the queue/state; an external voice-chat streamer (pytgcalls worker)
// consumes commands through /api/public/player/worker and reports progress back.

import { eqFilterChain } from "./audio";
import { db } from "./db.server";

export type PlayerStatus = "idle" | "playing" | "paused" | "buffering" | "stopped";
export type RepeatMode = "off" | "one" | "all";

export type Track = {
  id: number;
  chat_id: number;
  position: number;
  title: string;
  source_url: string | null;
  stream_url: string | null;
  duration_sec: number | null;
  media_type: string;
  requested_by: number | null;
  requested_by_name: string | null;
  status: string;
};

export type PlayerState = {
  chat_id: number;
  status: PlayerStatus;
  current_track_id: number | null;
  volume: number;
  repeat_mode: RepeatMode;
  shuffle: boolean;
  position_sec: number;
  worker_seen_at: string | null;
  eq_preset: string;
  theme: string;
  bass: number;
  speed: number;
  vc_muted: boolean;
  lights: string;
};

const DEFAULT_STATE: Omit<PlayerState, "chat_id"> = {
  status: "idle",
  current_track_id: null,
  volume: 60,
  repeat_mode: "off",
  shuffle: false,
  position_sec: 0,
  worker_seen_at: null,
  eq_preset: "flat",
  theme: "neon",
  bass: 0,
  speed: 1,
  vc_muted: false,
  lights: "off",
};

export async function getState(chatId: number): Promise<PlayerState> {
  const { data } = await db().from("player_state").select("*").eq("chat_id", chatId).maybeSingle();
  if (data) return data as PlayerState;
  await db().from("player_state").upsert({ chat_id: chatId }, { onConflict: "chat_id" });
  return { chat_id: chatId, ...DEFAULT_STATE };
}

export async function patchState(chatId: number, patch: Partial<PlayerState>) {
  await db()
    .from("player_state")
    .upsert(
      { chat_id: chatId, ...patch, updated_at: new Date().toISOString() },
      { onConflict: "chat_id" },
    );
  return getState(chatId);
}

export async function getCurrent(chatId: number): Promise<Track | null> {
  const state = await getState(chatId);
  if (!state.current_track_id) return null;
  const { data } = await db()
    .from("media_queue")
    .select("*")
    .eq("id", state.current_track_id)
    .maybeSingle();
  return (data as Track) ?? null;
}

export async function getQueue(chatId: number, limit = 20): Promise<Track[]> {
  const { data } = await db()
    .from("media_queue")
    .select("*")
    .eq("chat_id", chatId)
    .eq("status", "queued")
    .order("position", { ascending: true })
    .limit(limit);
  return (data ?? []) as Track[];
}

async function nextPosition(chatId: number) {
  const { data } = await db()
    .from("media_queue")
    .select("position")
    .eq("chat_id", chatId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.position ?? 0) + 1;
}

/** Resolve a user request into a playable track descriptor. */
export function resolveRequest(query: string): {
  title: string;
  source_url: string | null;
  media_type: string;
} {
  const trimmed = query.trim();
  const isUrl = /^https?:\/\//i.test(trimmed);
  const isVideo = /\.(mp4|mkv|webm|mov)(\?|$)/i.test(trimmed) || /youtu\.?be/i.test(trimmed);
  return {
    title: isUrl
      ? decodeURIComponent(trimmed.split("/").pop() || trimmed).slice(0, 120)
      : trimmed.slice(0, 120),
    source_url: isUrl ? trimmed : null,
    media_type: isVideo ? "video" : "audio",
  };
}

export async function enqueue(
  chatId: number,
  query: string,
  requester: { id: number; name: string },
  attachment?: {
    title?: string | undefined;
    file_id?: string | undefined;
    duration?: number | undefined;
    media_type?: string | undefined;
  },
): Promise<{ track: Track; startedNow: boolean }> {
  const resolved = resolveRequest(query || attachment?.title || "بدون نام");
  const position = await nextPosition(chatId);

  const { data } = await db()
    .from("media_queue")
    .insert({
      chat_id: chatId,
      position,
      title: attachment?.title ?? resolved.title,
      source_url: resolved.source_url,
      stream_url: attachment?.file_id ?? null,
      duration_sec: attachment?.duration ?? null,
      media_type: attachment?.media_type ?? resolved.media_type,
      requested_by: requester.id,
      requested_by_name: requester.name,
      status: "queued",
    })
    .select("*")
    .single();

  const track = data as Track;
  const state = await getState(chatId);
  let startedNow = false;

  if (!state.current_track_id || state.status === "idle" || state.status === "stopped") {
    await startTrack(chatId, track);
    startedNow = true;
  }
  return { track, startedNow };
}

async function startTrack(chatId: number, track: Track) {
  await db().from("media_queue").update({ status: "playing" }).eq("id", track.id);
  await patchState(chatId, { current_track_id: track.id, status: "playing", position_sec: 0 });
}

export async function play(chatId: number) {
  const current = await getCurrent(chatId);
  if (current) return patchState(chatId, { status: "playing" });
  const [next] = await getQueue(chatId, 1);
  if (!next) return patchState(chatId, { status: "idle" });
  await startTrack(chatId, next);
  return getState(chatId);
}

export async function pause(chatId: number) {
  return patchState(chatId, { status: "paused" });
}

export async function resume(chatId: number) {
  const state = await getState(chatId);
  if (!state.current_track_id) return play(chatId);
  return patchState(chatId, { status: "playing" });
}

export async function stop(chatId: number) {
  await db()
    .from("media_queue")
    .update({ status: "done" })
    .eq("chat_id", chatId)
    .neq("status", "done");
  return patchState(chatId, { status: "stopped", current_track_id: null, position_sec: 0 });
}

export async function skip(chatId: number): Promise<Track | null> {
  const state = await getState(chatId);
  const current = await getCurrent(chatId);

  if (current && state.repeat_mode === "one") {
    await patchState(chatId, { position_sec: 0, status: "playing" });
    return current;
  }

  if (current) {
    const finishedStatus = state.repeat_mode === "all" ? "queued" : "done";
    const position = state.repeat_mode === "all" ? await nextPosition(chatId) : current.position;
    await db()
      .from("media_queue")
      .update({ status: finishedStatus, position })
      .eq("id", current.id);
  }

  let queue = await getQueue(chatId, 50);
  if (state.shuffle && queue.length > 1) {
    queue = [...queue].sort(() => Math.random() - 0.5);
  }
  const next = queue[0];
  if (!next) {
    await patchState(chatId, { status: "idle", current_track_id: null, position_sec: 0 });
    return null;
  }
  await startTrack(chatId, next);
  return next;
}

export async function setVolume(chatId: number, volume: number) {
  const clamped = Math.max(0, Math.min(100, Math.round(volume)));
  return patchState(chatId, { volume: clamped });
}

export async function cycleRepeat(chatId: number): Promise<RepeatMode> {
  const state = await getState(chatId);
  const order: RepeatMode[] = ["off", "one", "all"];
  const next = order[(order.indexOf(state.repeat_mode) + 1) % order.length]!;
  await patchState(chatId, { repeat_mode: next });
  return next;
}

export async function toggleShuffle(chatId: number) {
  const state = await getState(chatId);
  const next = !state.shuffle;
  await patchState(chatId, { shuffle: next });
  return next;
}

export async function clearQueue(chatId: number) {
  await db().from("media_queue").delete().eq("chat_id", chatId).eq("status", "queued");
}

export async function removeAt(chatId: number, index: number) {
  const queue = await getQueue(chatId, 100);
  const target = queue[index - 1];
  if (!target) return null;
  await db().from("media_queue").delete().eq("id", target.id);
  return target;
}

export function formatDuration(seconds?: number | null) {
  if (!seconds || seconds < 0) return "--:--";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function progressBar(position: number, duration?: number | null, width = 14) {
  if (!duration || duration <= 0) return "▬".repeat(width);
  const filled = Math.max(0, Math.min(width - 1, Math.round((position / duration) * width)));
  return `${"▬".repeat(filled)}🔘${"▬".repeat(width - filled - 1)}`;
}

// ---------------------------------------------------------------- worker bridge

/** Jobs the external voice-chat streamer should currently be running. */
export async function claimJobs() {
  const { data } = await db()
    .from("player_state")
    .select(
      "chat_id, status, volume, position_sec, current_track_id, eq_preset, bass, speed, vc_muted",
    )
    .in("status", ["playing", "paused", "buffering", "stopped"]);

  const rows = (data ?? []) as Array<{
    chat_id: number;
    status: PlayerStatus;
    volume: number;
    position_sec: number;
    current_track_id: number | null;
    eq_preset: string;
    bass: number;
    speed: number;
    vc_muted: boolean;
  }>;

  const jobs = [];
  for (const row of rows) {
    let track: Track | null = null;
    if (row.current_track_id) {
      const { data: t } = await db()
        .from("media_queue")
        .select("*")
        .eq("id", row.current_track_id)
        .maybeSingle();
      track = (t as Track | null) ?? null;
    }
    const vc = await pendingVcActions(row.chat_id);
    jobs.push({
      chat_id: row.chat_id,
      action: row.status,
      volume: row.volume,
      position_sec: row.position_sec,
      eq_preset: row.eq_preset ?? "flat",
      bass: row.bass ?? 0,
      speed: Number(row.speed ?? 1),
      vc_muted: Boolean(row.vc_muted),
      audio_filter: eqFilterChain(row.eq_preset ?? "flat", row.bass ?? 0, Number(row.speed ?? 1)),
      vc_actions: vc,
      track: track
        ? {
            id: track.id,
            title: track.title,
            source_url: track.source_url,
            stream_url: track.stream_url,
            media_type: track.media_type,
            // yt-dlp search phrase when there is no direct/full audio URL
            query: track.source_url ? null : track.title,
          }
        : null,
    });
  }
  return jobs;
}

export async function touchWorker(chatId: number) {
  await db()
    .from("player_state")
    .update({ worker_seen_at: new Date().toISOString() })
    .eq("chat_id", chatId);
}

export async function reportProgress(chatId: number, positionSec: number) {
  await patchState(chatId, { position_sec: Math.round(positionSec), status: "playing" });
}

export async function reportFinished(chatId: number) {
  return skip(chatId);
}

export async function reportError(chatId: number, message: string) {
  const current = await getCurrent(chatId);
  if (current) {
    await db()
      .from("media_queue")
      .update({ status: "error", error: message.slice(0, 300) })
      .eq("id", current.id);
  }
  return skip(chatId);
}

// ---------------------------------------------------------------- dsp / theme

export async function setEq(chatId: number, presetId: string) {
  return patchState(chatId, { eq_preset: presetId });
}

export async function setLights(chatId: number, id: string) {
  return patchState(chatId, { lights: id });
}

export async function setTheme(chatId: number, themeId: string) {
  return patchState(chatId, { theme: themeId });
}

export async function setBass(chatId: number, delta: number) {
  const state = await getState(chatId);
  return patchState(chatId, { bass: Math.max(-6, Math.min(12, (state.bass ?? 0) + delta)) });
}

export async function setSpeed(chatId: number, speed: number) {
  return patchState(chatId, { speed: Math.max(0.5, Math.min(2, Number(speed.toFixed(2)))) });
}

export async function seek(chatId: number, deltaSec: number) {
  const state = await getState(chatId);
  const current = await getCurrent(chatId);
  const max = current?.duration_sec ?? 86400;
  const next = Math.max(0, Math.min(max, state.position_sec + deltaSec));
  return patchState(chatId, { position_sec: next });
}

/** Jump straight to the Nth track in the queue. */
export async function jumpTo(chatId: number, index: number): Promise<Track | null> {
  const queue = await getQueue(chatId, 100);
  const target = queue[index - 1];
  if (!target) return null;
  const current = await getCurrent(chatId);
  if (current) await db().from("media_queue").update({ status: "done" }).eq("id", current.id);
  await db().from("media_queue").update({ status: "playing" }).eq("id", target.id);
  await patchState(chatId, { current_track_id: target.id, status: "playing", position_sec: 0 });
  return target;
}

/** Push a track to the front of the queue. */
export async function playNext(chatId: number, trackId: number) {
  const [head] = await getQueue(chatId, 1);
  const position = (head?.position ?? 1) - 1;
  await db().from("media_queue").update({ position }).eq("id", trackId);
}

// ---------------------------------------------------------------- voice chat

export type VcAction =
  | "join"
  | "join_chat"
  | "leave"
  | "mute_user"
  | "unmute_user"
  | "mute_all"
  | "unmute_all"
  | "record_start"
  | "record_stop";

export async function queueVcAction(
  chatId: number,
  action: VcAction,
  targetUserId?: number | null,
  payload: Record<string, unknown> = {},
) {
  const { error } = await db()
    .from("vc_actions")
    .insert({
      chat_id: chatId,
      action,
      target_user_id: targetUserId ?? null,
      payload,
    });
  if (error) throw error;
}

export async function pendingVcActions(chatId?: number) {
  let query = db()
    .from("vc_actions")
    .select("*")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(50);
  if (chatId) query = query.eq("chat_id", chatId);
  const { data } = await query;
  return (data ?? []) as Array<{
    id: number;
    chat_id: number;
    action: VcAction;
    target_user_id: number | null;
    payload: Record<string, unknown>;
  }>;
}

export async function ackVcActions(ids: number[]) {
  if (!ids.length) return;
  await db().from("vc_actions").update({ status: "done" }).in("id", ids);
}