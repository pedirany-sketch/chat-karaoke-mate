// Legacy webhook (connector gateway) — always runs as the music bot.
import { createFileRoute } from "@tanstack/react-router";
import { handleUpdate } from "@/lib/telegram/router.server";
import { runAsBot } from "@/lib/telegram/tg.server";
import { safeEqual, webhookSecret } from "@/lib/telegram/worker-auth.server";

export const Route = createFileRoute("/api/public/telegram/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const provided = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
        if (!safeEqual(provided, webhookSecret())) {
          return new Response("Unauthorized", { status: 401 });
        }
        let update: Record<string, unknown>;
        try {
          update = await request.json();
        } catch {
          return Response.json({ ok: true, ignored: true });
        }
        try {
          await runAsBot("pedi-music", () => handleUpdate(update as Record<string, any>));
        } catch (error) {
          console.error("telegram update failed", error);
        }
        return Response.json({ ok: true });
      },
    },
  },
});