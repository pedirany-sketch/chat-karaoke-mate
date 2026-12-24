import { db } from "./db.server";
import { workerCanServe } from "./connection-policy";
import { claimStream } from "./locks.server";

export async function workerOwnsChat(chatId: number, workerId: string) {
  const { data, error } = await db().from("tg_groups").select("voice_worker_id").eq("chat_id", chatId).maybeSingle();
  if (error) throw error;
  if (!data || !workerCanServe(data.voice_worker_id, workerId)) return false;
  return claimStream(chatId, workerId);
}