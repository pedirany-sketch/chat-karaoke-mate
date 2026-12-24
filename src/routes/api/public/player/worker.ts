// Bridge for the external voice-chat streamer (pytgcalls worker).
// GET  -> next job for the worker      POST -> progress / finished / error report
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { safeEqual, workerKey } from "@/lib/telegram/worker-auth.server";
import { workerOwnsChat } from "@/lib/telegram/worker-access.server";
import { db } from "@/lib/telegram/db.server";
import { assistantJoined, assistantJoinFailed } from "@/lib/telegram/assistant.server";
import {
  claimJobs,
  reportError,
  reportFinished,
  reportProgress,
  touchWorker,
  ackVcActions,
  pendingVcActions,
} from "@/lib/telegram/player.server";

const reportSchema = z.object({
  chat_id: z.number(),
  event: z.enum(["progress", "finished", "error", "heartbeat", "joined", "join_error"]),
  assistant_id: z.number().optional(),
  action_id: z.number().optional(),
  position_sec: z.number().min(0).max(86400).optional(),
  track_id: z.number().optional(),
  message: z.string().max(500).optional(),
  worker_id: z.string().max(80).optional(),
});

function workerIdOf(request: Request, fallback?: string) {
  const url = new URL(request.url);
  return (
    request.headers.get("X-Worker-Id") || url.searchParams.get("worker_id") || fallback || "default"
  );
}

async function authorize(request: Request) {
  const provided = request.headers.get("X-Worker-Key") ?? "";
  return safeEqual(provided, await workerKey());
}

export const Route = createFileRoute("/api/public/player/worker")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!(await authorize(request))) return new Response("Unauthorized", { status: 401 });
        const workerId = workerIdOf(request);
        const all = await claimJobs();
        // Only hand a chat to the worker that currently holds its stream lease,
        // so two workers can run side by side without fighting over one call.
        const owned = [];
        for (const job of all) {
          if (await workerOwnsChat(job.chat_id, workerId)) owned.push(job);
        }
        // Group-join requests are independent of playback state: the assistant
        // must be able to enter a brand-new group before anything plays there.
        const candidates = (await pendingVcActions())
          .filter((a) => a.action === "join_chat")
          .map((a) => ({ id: a.id, chat_id: a.chat_id, invite_link: a.payload?.["invite_link"] ?? null }));
        const joins = [];
        for (const join of candidates) {
          if (await workerOwnsChat(join.chat_id, workerId)) joins.push(join);
        }
        return Response.json({ jobs: owned, join_jobs: joins, worker_id: workerId });
      },
      POST: async ({ request }) => {
        if (!(await authorize(request))) return new Response("Unauthorized", { status: 401 });
        const parsed = reportSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "invalid payload" }, { status: 400 });
        const body = parsed.data;

        // renew the lease on every report so the owner keeps the chat
        if (!(await workerOwnsChat(body.chat_id, workerIdOf(request, body.worker_id)))) {
          return Response.json({ error: "This worker does not own the group" }, { status: 409 });
        }
        if (body.action_id) {
          const { data, error } = await db().from("vc_actions").select("chat_id, action").eq("id", body.action_id).maybeSingle();
          if (error || !data || data.chat_id !== body.chat_id || data.action !== "join_chat") {
            return Response.json({ error: "Invalid group action" }, { status: 400 });
          }
        }
        await touchWorker(body.chat_id);
        if (body.event === "progress") await reportProgress(body.chat_id, body.position_sec ?? 0);
        if (body.event === "finished") await reportFinished(body.chat_id);
        if (body.event === "joined") {
          if (!body.assistant_id) return Response.json({ error: "assistant_id required" }, { status: 400 });
          await assistantJoined(body.chat_id, body.assistant_id);
          if (body.action_id) await ackVcActions([body.action_id]);
        }
        if (body.event === "join_error" || (body.event === "error" && body.message?.startsWith("join failed:"))) {
          await assistantJoinFailed(body.chat_id, body.message ?? "ورود دستیار ناموفق بود");
          if (body.action_id) await ackVcActions([body.action_id]);
        }
        if (body.event === "error") await reportError(body.chat_id, body.message ?? "stream error");
        return Response.json({ ok: true });
      },
    },
  },
});