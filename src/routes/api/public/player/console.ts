// Owner console for real playback: enqueue a song / YouTube link into a group's
// voice-chat queue from the /setup page, and drive transport there.
// Gated by the owner worker key (same key the voice worker uses).
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import * as player from "@/lib/telegram/player.server";
import { searchTrack } from "@/lib/telegram/search.server";
import { deliverTrack, streamerOnline } from "@/lib/telegram/deliver.server";
import { renderPlayerPanel } from "@/lib/telegram/panels.server";
import { runAsBot, tryCall } from "@/lib/telegram/tg.server";
import { safeEqual, workerKey } from "@/lib/telegram/worker-auth.server";
import { db } from "@/lib/telegram/db.server";
import { getAssistant, inviteAssistant } from "@/lib/telegram/assistant.server";

const schema = z.object({
  worker_key: z.string().min(10).max(200),
  action: z.enum([
    "status",
    "play",
    "pause",
    "resume",
    "stop",
    "skip",
    "volume",
    "ping",
    "groups",
    "assistant",
    "assign_worker",
  ]),
  chat_id: z.union([z.string(), z.number()]).optional(),
  worker_id: z.string().trim().max(80).regex(/^[a-zA-Z0-9_.-]*$/).optional(),
  query: z.string().max(400).optional(),
  volume: z.number().int().min(0).max(100).optional(),
});

const MUSIC_BOT = "pedi-music" as const;

async function snapshot(chatId: number) {
  const { data: group, error } = await db().from("tg_groups").select("voice_worker_id").eq("chat_id", chatId).maybeSingle();
  if (error) throw error;
  const state = await player.getState(chatId);
  const [current, queue, assistant] = await Promise.all([
    player.getCurrent(chatId),
    player.getQueue(chatId, 10),
    getAssistant(chatId),
  ]);
  return {
    voice_worker_id: group?.voice_worker_id ?? null,
    chat_id: chatId,
    status: state.status,
    volume: state.volume,
    streamer_online: streamerOnline(state),
    worker_seen_at: state.worker_seen_at,
    assistant_status: assistant.assistant_status,
    assistant_id: assistant.assistant_id,
    assistant_error: assistant.assistant_error,
    current: current ? { id: current.id, title: current.title } : null,
    queue: queue.map((t) => ({ id: t.id, title: t.title, by: t.requested_by_name })),
  };
}

export const Route = createFileRoute("/api/public/player/console")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = schema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "invalid payload" }, { status: 400 });
        const body = parsed.data;

        if (!safeEqual(body.worker_key.trim(), await workerKey())) {
          return Response.json({ error: "کلید نامعتبر است / invalid worker key" }, { status: 401 });
        }

        if (body.action === "groups") {
          const { data } = await db()
            .from("tg_groups")
            .select("chat_id, title, username, assistant_status")
            .eq("is_active", true)
            .order("updated_at", { ascending: false })
            .limit(30);
          return Response.json({ ok: true, groups: data ?? [] });
        }

        const chatId = Number(body.chat_id);
        if (!Number.isFinite(chatId) || chatId === 0) {
          return Response.json({ error: "شناسه گروه نامعتبر است / invalid chat id" }, { status: 400 });
        }

        try {
          return await runAsBot(MUSIC_BOT, async () => {
            switch (body.action) {
              case "assign_worker": {
                const { data, error } = await db().from("tg_groups").update({ voice_worker_id: body.worker_id || null }).eq("chat_id", chatId).select("chat_id").maybeSingle();
                if (error || !data) return Response.json({ error: "ثبت پخش‌کننده برای این گروه ناموفق بود" }, { status: 400 });
                break;
              }
              case "status":
                break;

              case "assistant": {
                const res = await inviteAssistant(chatId, true);
                if (!res.ok) {
                  return Response.json(
                    {
                      error: `دعوت دستیار ناموفق بود؛ ربات باید در گروه ادمین با اجازه «دعوت کاربر» باشد. / ${res.error}`,
                    },
                    { status: 502 },
                  );
                }
                break;
              }

              case "ping": {
                const sent = await tryCall("sendMessage", {
                  chat_id: chatId,
                  text: "✅ اتصال پدی موزیک به این گروه برقرار است.\n<i>Pedi Music is connected to this group.</i>",
                  parse_mode: "HTML",
                });
                await inviteAssistant(chatId).catch(() => null);
                if (!sent) {
                  return Response.json(
                    {
                      error:
                        "ارسال پیام ناموفق بود؛ ربات را به گروه اضافه و ادمین کنید / could not post to this group",
                    },
                    { status: 502 },
                  );
                }
                break;
              }

              case "play": {
                // make sure the streaming account is on its way into this group
                await inviteAssistant(chatId).catch(() => null);
                const query = (body.query ?? "").trim();
                if (!query) {
                  return Response.json({ error: "نام آهنگ یا لینک را وارد کنید" }, { status: 400 });
                }
                const found = await searchTrack(query);
                // Never hand the 30s catalog preview to the live voice worker:
                // when the streamer is online send only the title so the worker
                // resolves the full song (domestic sites first, then YouTube).
                const live = streamerOnline(await player.getState(chatId));
                const usePreview = !!found && (!found.preview || !live);
                const { track, startedNow } = await player.enqueue(
                  chatId,
                  found && !usePreview ? found.title : query,
                  { id: 0, name: "پنل مالک" },
                  found && usePreview
                    ? {
                        title: found.title,
                        file_id: found.url,
                        duration: found.duration ?? undefined,
                        media_type: "audio",
                      }
                    : undefined,
                );
                if (startedNow) {
                  const state = await player.getState(chatId);
                  if (!streamerOnline(state)) {
                    await deliverTrack(
                      chatId,
                      track,
                      found?.preview ? "پیش‌نمایش ۳۰ ثانیه‌ای · 30s preview" : undefined,
                    );
                  }
                }
                await tryCall("sendMessage", {
                  chat_id: chatId,
                  text: await renderPlayerPanel(chatId),
                  parse_mode: "HTML",
                });
                break;
              }

              case "pause":
                await player.pause(chatId);
                break;
              case "resume":
                await player.resume(chatId);
                break;
              case "stop":
                await player.stop(chatId);
                break;
              case "skip": {
                const next = await player.skip(chatId);
                if (next) {
                  const state = await player.getState(chatId);
                  if (!streamerOnline(state)) await deliverTrack(chatId, next);
                }
                break;
              }
              case "volume":
                await player.setVolume(chatId, body.volume ?? 60);
                break;
            }

            return Response.json({ ok: true, state: await snapshot(chatId) });
          });
        } catch (error) {
          return Response.json({ error: String(error).slice(0, 300) }, { status: 502 });
        }
      },
    },
  },
});