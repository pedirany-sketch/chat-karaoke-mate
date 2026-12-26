import { createFileRoute } from "@tanstack/react-router";
import {
  createTelegramSession,
  isTrustedAppRequest,
  telegramSessionCookie,
  verifyTelegramInitData,
} from "@/lib/auth/telegram.server";

export const Route = createFileRoute("/api/public/auth/telegram")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isTrustedAppRequest(request)) {
          return Response.json({ ok: false, error: "Untrusted request origin" }, { status: 403 });
        }
        const body = await request.json().catch(() => null) as { initData?: unknown } | null;
        if (!body || typeof body.initData !== "string") {
          return Response.json({ ok: false, error: "Telegram Mini App data is required" }, { status: 400 });
        }
        const verified = await verifyTelegramInitData(body.initData).catch(() => null);
        if (!verified) {
          return Response.json({ ok: false, error: "Telegram identity could not be verified" }, { status: 401 });
        }
        const session = createTelegramSession(verified.botToken);
        return Response.json(
          { ok: true, identity: { userId: `telegram:${verified.telegramId}`, role: "owner" } },
          { headers: {
            "Set-Cookie": telegramSessionCookie(session),
            "Cache-Control": "no-store",
            "Pragma": "no-cache",
          } },
        );
      },
    },
  },
});
