import { createFileRoute } from "@tanstack/react-router";
import { clearTelegramSessionCookie, isTrustedAppRequest } from "@/lib/auth/telegram.server";

export const Route = createFileRoute("/api/public/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isTrustedAppRequest(request)) {
          return Response.json({ ok: false }, { status: 403 });
        }
        return Response.json({ ok: true }, {
          headers: {
            "Set-Cookie": clearTelegramSessionCookie(),
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
});
