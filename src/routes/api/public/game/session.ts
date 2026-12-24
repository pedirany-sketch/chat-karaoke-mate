// Game session validation + score submission (token-scoped, no user auth needed).
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const submitSchema = z.object({
  token: z.string().min(10).max(64),
  score: z.number().int().min(0).max(5_000_000),
  wave: z.number().int().min(0).max(999),
  kills: z.number().int().min(0).max(100000).optional(),
});

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export const Route = createFileRoute("/api/public/game/session")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = new URL(request.url).searchParams.get("t") ?? "";
        if (token.length < 10) return Response.json({ error: "invalid" }, { status: 400 });
        const db = await admin();
        const { data } = await db
          .from("game_tokens")
          .select("token, chat_id, user_id, display_name, expires_at")
          .eq("token", token)
          .maybeSingle();
        if (!data || Date.parse(data.expires_at) < Date.now()) {
          return Response.json({ error: "expired" }, { status: 404 });
        }
        const { data: best } = await db
          .from("game_scores")
          .select("score, wave")
          .eq("user_id", data.user_id)
          .order("score", { ascending: false })
          .limit(1)
          .maybeSingle();
        const { data: top } = await db
          .from("game_scores")
          .select("display_name, score")
          .eq("chat_id", data.chat_id ?? 0)
          .order("score", { ascending: false })
          .limit(5);
        return Response.json({
          player: data.display_name,
          best: best?.score ?? 0,
          bestWave: best?.wave ?? 0,
          top: top ?? [],
        });
      },
      POST: async ({ request }) => {
        const parsed = submitSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
        const { token, score, wave } = parsed.data;
        const db = await admin();
        const { data: session } = await db
          .from("game_tokens")
          .select("chat_id, user_id, display_name, expires_at")
          .eq("token", token)
          .maybeSingle();
        if (!session || Date.parse(session.expires_at) < Date.now()) {
          return Response.json({ error: "expired" }, { status: 404 });
        }
        await db.from("game_scores").insert({
          chat_id: session.chat_id,
          user_id: session.user_id,
          display_name: session.display_name,
          score,
          wave,
        });
        const { data: rank } = await db
          .from("game_scores")
          .select("id", { count: "exact", head: false })
          .eq("chat_id", session.chat_id ?? 0)
          .gt("score", score);
        return Response.json({ ok: true, rank: (rank?.length ?? 0) + 1 });
      },
    },
  },
});