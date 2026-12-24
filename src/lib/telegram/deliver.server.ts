// In-chat playback fallback.
// Real voice-chat streaming needs the external pytgcalls worker. When that
// worker is offline the bot still *plays* the track by delivering the audio
// straight into the chat, so /play always produces sound.

import { sendAudio, sendMessage, escapeHtml } from "./tg.server";
import type { PlayerState, Track } from "./player.server";

export function streamerOnline(state: Pick<PlayerState, "worker_seen_at">) {
  return Boolean(
    state.worker_seen_at && Date.now() - Date.parse(state.worker_seen_at) < 60_000,
  );
}

/** Send the track into the chat as a playable audio message. */
export async function deliverTrack(chatId: number, track: Track, note?: string) {
  const source = track.stream_url ?? track.source_url;
  if (!source) {
    await sendMessage(
      chatId,
      "⚠️ برای این آهنگ فایل قابل پخشی پیدا نشد.\n<i>No playable file found for this track.</i>",
    );
    return false;
  }
  try {
    await sendAudio(chatId, source, {
      title: track.title.slice(0, 64),
      performer: track.requested_by_name ?? "Pedimusic",
      caption: [
        `🎧 <b>${escapeHtml(track.title)}</b>`,
        note ? `<i>${escapeHtml(note)}</i>` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    });
    return true;
  } catch {
    await sendMessage(
      chatId,
      `⚠️ پخش این فایل ممکن نشد: <b>${escapeHtml(track.title)}</b>\n<i>Could not play this file.</i>`,
    );
    return false;
  }
}