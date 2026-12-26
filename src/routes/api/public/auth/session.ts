import { createFileRoute } from "@tanstack/react-router";
import { authorizeExternal } from "@/lib/auth/verify.server";
export const Route = createFileRoute("/api/public/auth/session")({
  server: { handlers: { GET: async ({ request }) => {
    const result = await authorizeExternal(request, ["user", "admin", "owner"]);
    if (result.response) return result.response;
    return Response.json(result.identity, { headers: { "Cache-Control": "no-store" } });
  } } },
});