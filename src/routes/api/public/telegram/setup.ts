import { authorizeExternal } from "@/lib/auth/verify.server";
// One-shot webhook wiring for both bots.
// POST with an externally verified Owner bearer -> registers /api/public/telegram/<bot> on Telegram
// for every bot that has credentials, and returns getWebhookInfo for each.
import { createFileRoute } from "@tanstack/react-router";
import { BOTS, type BotId } from "@/lib/telegram/bots";
import { callTelegram, resolveBotToken, runAsBot } from "@/lib/telegram/tg.server";
import { resolvedBotWebhookSecret } from "@/lib/telegram/worker-auth.server";

export const Route = createFileRoute("/api/public/telegram/setup")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authorization = await authorizeExternal(request, ["owner"]);
        if (authorization.response) return authorization.response;
        const origin = new URL(request.url).origin;
        const results: Record<string, unknown> = {};

        for (const id of Object.keys(BOTS) as BotId[]) {
          const def = BOTS[id];
          if (!(await resolveBotToken(id)) && !def.gatewayFallback) {
            results[id] = { skipped: `${def.tokenEnv} not configured` };
            continue;
          }
          try {
            await runAsBot(id, async () => {
              await callTelegram("setWebhook", {
                url: `${origin}/api/public/telegram/${id}`,
                secret_token: await resolvedBotWebhookSecret(id, def.tokenEnv),
                allowed_updates: [
                  "message",
                  "edited_message",
                  "callback_query",
                  "my_chat_member",
                  "chat_member",
                  "pre_checkout_query",
                ],
                drop_pending_updates: false,
              });
              results[id] = await callTelegram("getWebhookInfo", {});
            });
          } catch (error) {
            results[id] = { error: "Operation unavailable" };
          }
        }
        return Response.json({ ok: true, results });
      },
    },
  },
});