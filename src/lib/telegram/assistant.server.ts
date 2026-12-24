// Voice-chat assistant onboarding.
//
// The Bot API cannot join a voice chat, so a real user account (the "assistant",
// driven by worker/voice_worker.py) has to be inside the group. This module
// automates that: the music bot mints a one-shot invite link, queues a
// `join_chat` job for the worker, and once the worker reports it joined, the bot
// promotes it with "manage video chats" rights.

import { db } from "./db.server";
import { queueVcAction } from "./player.server";
import { callTelegram, runAsBot } from "./tg.server";
import { ASSISTANT_INVITE_SECONDS, assistantIsMember, reusableInvitation } from "./assistant-policy";

const MUSIC_BOT = "pedi-music" as const;

export type GroupAssistant = {
  chat_id: number;
  assistant_id: number | null;
  assistant_status: string;
  assistant_error: string | null;
  assistant_at: string | null;
};

export async function getAssistant(chatId: number): Promise<GroupAssistant> {
  const { data, error } = await db()
    .from("tg_groups")
    .select("chat_id, assistant_id, assistant_status, assistant_error, assistant_at")
    .eq("chat_id", chatId)
    .maybeSingle();
  if (error) throw error;
  return (
    (data as GroupAssistant | null) ?? {
      chat_id: chatId,
      assistant_id: null,
      assistant_status: "none",
      assistant_error: null,
      assistant_at: null,
    }
  );
}

async function patch(chatId: number, values: Record<string, unknown>) {
  const { error } = await db()
    .from("tg_groups")
    .update({ ...values, assistant_at: new Date().toISOString() })
    .eq("chat_id", chatId);
  if (error) throw error;
}

/**
 * Ask the streaming account to join `chatId` and prepare voice-chat rights.
 * Safe to call repeatedly: it no-ops once the assistant is already promoted.
 */
export async function inviteAssistant(chatId: number, force = false) {
  const current = await getAssistant(chatId);
  try {
    if (current.assistant_id) {
      const member = await runAsBot(MUSIC_BOT, () => callTelegram<{ status: string }>("getChatMember", {
        chat_id: chatId, user_id: current.assistant_id,
      }));
      if (assistantIsMember(member.status)) {
        const result = await assistantJoined(chatId, current.assistant_id);
        return { ok: true, status: result.promoted ? "ready" as const : "joined" as const, assistant_id: current.assistant_id };
      }
    }
    const { data: pending, error: pendingError } = await db().from("vc_actions")
      .select("id").eq("chat_id", chatId).eq("action", "join_chat").eq("status", "pending");
    if (pendingError) throw pendingError;
    if (current.assistant_status === "invited" && reusableInvitation(current.assistant_at, !!pending?.length, force)) {
      return { ok: true, status: "invited" as const, assistant_id: null };
    }
    const link = await runAsBot(MUSIC_BOT, async () => {
      const res = await callTelegram<{ invite_link: string }>("createChatInviteLink", {
        chat_id: chatId,
        name: "Voice assistant",
        member_limit: 1,
        creates_join_request: false,
        expire_date: Math.floor(Date.now() / 1000) + ASSISTANT_INVITE_SECONDS,
      });
      return res.invite_link;
    });
    const { error: retireError } = await db().from("vc_actions").update({ status: "done" })
      .eq("chat_id", chatId).eq("action", "join_chat").eq("status", "pending");
    if (retireError) throw retireError;
    await queueVcAction(chatId, "join_chat", null, { invite_link: link });
    await patch(chatId, { assistant_status: "invited", assistant_error: null });
    return { ok: true, status: "invited" as const, invite_link: link };
  } catch (error) {
    const message = String(error).slice(0, 300);
    await patch(chatId, { assistant_status: "error", assistant_error: message });
    return { ok: false, status: "error" as const, error: message };
  }
}

/**
 * Called from the worker bridge once the streaming account is inside the group:
 * store its id and give it voice-chat management rights.
 */
export async function assistantJoined(chatId: number, assistantId: number) {
  let promoted = false;
  let promotionError: string | null = null;
  try {
    await runAsBot(MUSIC_BOT, () =>
    callTelegram("promoteChatMember", {
      chat_id: chatId,
      user_id: assistantId,
      can_manage_video_chats: true,
      can_invite_users: true,
      can_delete_messages: false,
      can_restrict_members: false,
      can_pin_messages: false,
      can_promote_members: false,
    })
    );
    promoted = true;
  } catch (error) {
    promotionError = String(error).slice(0, 300);
  }
  await patch(chatId, {
    assistant_id: assistantId,
    assistant_status: promoted ? "ready" : "joined",
    assistant_error: promoted
      ? null
      : `ربات نتوانست دستیار را ادمین کند؛ اجازه «افزودن ادمین» را بررسی کنید. ${promotionError ?? ""}`,
  });
  return { promoted: Boolean(promoted) };
}

export async function assistantJoinFailed(chatId: number, message: string) {
  await patch(chatId, { assistant_status: "error", assistant_error: message.slice(0, 300) });
}