// Per-bot webhook: /api/public/telegram/pedi and /api/public/telegram/pedi-music.
// Each bot validates its own secret token and runs the shared router inside its
// own bot context, so handlers never cross over between the two bots.
import { createFileRoute } from "@tanstack/react-router";
import { botDef, isBotId } from "@/lib/telegram/bots";
import { handleUpdate } from "@/lib/telegram/router.server";
import { runAsBot } from "@/lib/telegram/tg.server";
import { resolvedBotWebhookSecret, safeEqual } from "@/lib/telegram/worker-auth.server";
import { db } from "@/lib/telegram/db.server";

export const Route = createFileRoute("/api/public/telegram/$bot")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const id = params.bot;
        if (!isBotId(id)) return new Response("Unknown bot", { status: 404 });
        const def = botDef(id);

        const provided = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
        if (!safeEqual(provided, await resolvedBotWebhookSecret(id, def.tokenEnv))) {
          return new Response("Unauthorized", { status: 401 });
        }

        let update: Record<string, unknown>;
        try {
          update = await request.json();
        } catch {
          return Response.json({ ok: true, ignored: true });
        }

        try {
          const { error } = await db().rpc("record_bot_delivery", { p_bot_id: id });
          if (error) throw error;
          await runAsBot(id, () => handleUpdate(update as Record<string, any>));
        } catch (error) {
          console.error(`[${id}] update failed`, error);
        }
        return Response.json({ ok: true });
      },
    },
  },
});