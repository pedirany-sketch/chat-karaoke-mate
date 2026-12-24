// Token console API — used by the /setup page.
// Everything here is gated by the owner-only worker key (send /workerkey to the
// bot in a private chat). Tokens are stored server-side in bot_registrations
// (no browser access) and are never sent back to the client.
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { BOTS, isBotId, type BotId } from "@/lib/telegram/bots";
import { callTelegram, resolveBotToken, runAsBot } from "@/lib/telegram/tg.server";
import { resolvedBotWebhookSecret, safeEqual, workerKey } from "@/lib/telegram/worker-auth.server";
import { webhookMatches, tokenMatchesBot } from "@/lib/telegram/connection-policy";
import { db } from "@/lib/telegram/db.server";

const bodySchema = z.object({
  worker_key: z.string().min(10).max(200),
  action: z.enum(["status", "save", "webhook", "clear"]),
  bot_id: z.string().max(30).optional(),
  token: z.string().max(200).optional(),
});

const ALLOWED_UPDATES = [
  "message",
  "edited_message",
  "callback_query",
  "my_chat_member",
  "chat_member",
  "pre_checkout_query",
];

async function statusOf(origin: string) {
  const out = [];
  for (const id of Object.keys(BOTS) as BotId[]) {
    const def = BOTS[id];
    const token = await resolveBotToken(id);
    const { data: registration } = await db().from("bot_registrations").select("bot_token, username, last_update_at, updates_count").eq("bot_id", id).maybeSingle();
    const entry: Record<string, unknown> = {
      id,
      label_fa: def.labelFa,
      label_en: def.labelEn,
      username: def.username,
      env_var: def.tokenEnv,
      token_source: registration?.bot_token && tokenMatchesBot(id, registration.username ?? undefined) ? "saved" : process.env[def.tokenEnv] ? "env" : "none",
      last_update_at: registration?.last_update_at ?? null,
      updates_count: registration?.updates_count ?? 0,
      webhook_url: `${origin}/api/public/telegram/${id}`,
      webhook: null as unknown,
      error: null as string | null,
    };
    if (token || def.gatewayFallback) {
      try {
        await runAsBot(id, async () => {
          const me = (await callTelegram("getMe", {})) as { username?: string };
          entry["live_username"] = me.username ?? null;
          const info = (await callTelegram("getWebhookInfo", {})) as {
            url?: string;
            pending_update_count?: number;
            last_error_message?: string;
          };
          entry["webhook"] = {
            url: info.url ?? "",
            pending: info.pending_update_count ?? 0,
            last_error: info.last_error_message ?? null,
            connected: webhookMatches(info.url ?? "", `${origin}/api/public/telegram/${id}`),
          };
        });
      } catch (error) {
        entry["error"] = String(error).slice(0, 300);
      }
    }
    out.push(entry);
  }
  return out;
}

async function setWebhookFor(id: BotId, origin: string) {
  const def = BOTS[id];
  return runAsBot(id, async () => {
    await callTelegram("setWebhook", {
      url: `${origin}/api/public/telegram/${id}`,
      secret_token: await resolvedBotWebhookSecret(id, def.tokenEnv),
      allowed_updates: ALLOWED_UPDATES,
      drop_pending_updates: false,
    });
    return callTelegram("getWebhookInfo", {});
  });
}

export const Route = createFileRoute("/api/public/telegram/tokens")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = bodySchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "invalid payload" }, { status: 400 });
        const body = parsed.data;

        if (!safeEqual(body.worker_key.trim(), await workerKey())) {
          return Response.json({ error: "کلید نامعتبر است / invalid worker key" }, { status: 401 });
        }
        const origin = new URL(request.url).origin;

        if (body.action === "status") {
          return Response.json({ ok: true, bots: await statusOf(origin) });
        }

        if (!body.bot_id || !isBotId(body.bot_id)) {
          return Response.json({ error: "unknown bot" }, { status: 400 });
        }
        const id = body.bot_id;

        if (body.action === "clear") {
          const { error: writeError } = await db()
            .from("bot_registrations")
            .upsert(
              { bot_id: id, bot_token: null, token_set_at: null },
              { onConflict: "bot_id" },
            );
          if (writeError) return Response.json({ error: "ذخیره توکن ناموفق بود" }, { status: 502 });
          return Response.json({ ok: true, bots: await statusOf(origin) });
        }

        if (body.action === "save") {
          const token = (body.token ?? "").trim();
          if (!/^\d{6,12}:[\w-]{30,}$/.test(token)) {
            return Response.json(
              { error: "قالب توکن درست نیست / token format looks wrong" },
              { status: 400 },
            );
          }
          // verify with Telegram before persisting
          let me: { username?: string; first_name?: string };
          try {
            const res = await fetch(`https://api.telegram.org/bot${token}/getMe`);
            if (!res.ok) return Response.json({ error: `تلگرام توکن را نپذیرفت (${res.status})` }, { status: 400 });
            const data = (await res.json()) as { ok: boolean; result?: typeof me; description?: string };
            if (!data.ok || !data.result) {
              return Response.json(
                { error: `توکن رد شد: ${data.description ?? "invalid"}` },
                { status: 400 },
              );
            }
            me = data.result;
            if (!tokenMatchesBot(id, me.username)) {
              return Response.json({ error: "برای تغییر ربات مقصد، توکن @Pedimusic_bot را وارد کنید؛ اتصال فعلی دست‌نخورده ماند." }, { status: 400 });
            }
          } catch {
            return Response.json({ error: "بررسی توکن در تلگرام فعلاً در دسترس نیست" }, { status: 502 });
          }

          const { error: writeError } = await db()
            .from("bot_registrations")
            .upsert(
              {
                bot_id: id,
                bot_token: token,
                username: me.username ?? null,
                token_set_at: new Date().toISOString(),
                token_by: "setup-page",
              },
              { onConflict: "bot_id" },
            );
          if (writeError) return Response.json({ error: "ذخیره توکن ناموفق بود" }, { status: 502 });
        }

        // save + webhook both (re)register the webhook
        let webhookError: string | null = null;
        try {
          await setWebhookFor(id, origin);
          const { error: writeError } = await db()
            .from("bot_registrations")
            .upsert(
              { bot_id: id, webhook_set_at: new Date().toISOString() },
              { onConflict: "bot_id" },
            );
          if (writeError) throw new Error("ثبت زمان اتصال ناموفق بود");
        } catch (error) {
          webhookError = String(error).slice(0, 300);
        }

        return Response.json({ ok: !webhookError, error: webhookError, bots: await statusOf(origin) });
      },
    },
  },
});