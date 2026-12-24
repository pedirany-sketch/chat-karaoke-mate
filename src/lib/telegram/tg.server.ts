// Telegram Bot API access.
//
// Two independent bots share this codebase (see ./bots.ts). Every request runs
// inside an async-local "bot context" so the correct token is picked:
//   • a direct Bot API token from the bot's own env var, when present
//   • otherwise the Lovable Telegram connector gateway (music bot only)

import { AsyncLocalStorage } from "node:async_hooks";
import { BOTS, DEFAULT_BOT, type BotId } from "./bots";
import { preferredToken, tokenMatchesBot } from "./connection-policy";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/telegram";
const API_URL = "https://api.telegram.org";

const botContext = new AsyncLocalStorage<BotId>();

/** Run a handler (webhook update, worker job…) as a specific bot. */
export function runAsBot<T>(id: BotId, fn: () => Promise<T>): Promise<T> {
  return botContext.run(id, fn);
}

export function currentBot(): BotId {
  return botContext.getStore() ?? DEFAULT_BOT;
}

export function botToken(id: BotId = currentBot()): string | null {
  return process.env[BOTS[id].tokenEnv] ?? null;
}

// Read saved credentials per request so rotations propagate across isolates.
export async function resolveBotToken(id: BotId = currentBot()): Promise<string | null> {
  let value: string | null = null;
  try {
    const { db } = await import("./db.server");
    const { data } = await db()
      .from("bot_registrations")
      .select("bot_token, username")
      .eq("bot_id", id)
      .maybeSingle();
    // The legacy music registration predates the requested bot migration.
    // Only the verified destination registration supersedes existing settings.
    if (tokenMatchesBot(id, data?.username ?? undefined)) value = data?.bot_token ?? null;
  } catch (error) {
    console.error("[telegram] token lookup failed", error);
  }
  return preferredToken(value, botToken(id));
}

export async function resolvedBotUsername(id: BotId = currentBot()) {
  // Bot API 10.5 returns BotFullInfo, including all active usernames.
  // Ask the actual selected bot, including after clearing a saved token.
  return runAsBot(id, async () => {
    const me = await callTelegram<{ username?: string; active_usernames?: string[] }>("getMe");
    return [...new Set([me.username || BOTS[id].username, ...(me.active_usernames ?? [])])];
  });
}

export type InlineButton = {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
};

function gatewayCredentials() {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["TELEGRAM_API_KEY"];
  if (!lovableKey) throw new Error("LOVABLE_API_KEY is not configured");
  if (!connectionKey) throw new Error("TELEGRAM_API_KEY is not configured");
  return { lovableKey, connectionKey };
}

export async function callTelegram<T = unknown>(
  method: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const id = currentBot();
  const def = BOTS[id];
  const token = await resolveBotToken(id);

  let response: Response;
  if (token) {
    response = await fetch(`${API_URL}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } else if (def.gatewayFallback) {
    const { lovableKey, connectionKey } = gatewayCredentials();
    response = await fetch(`${GATEWAY_URL}/${method}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${lovableKey}`,
        "X-Connection-Api-Key": connectionKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } else {
    throw new Error(`${def.tokenEnv} is not configured for bot ${id}`);
  }


  if (!response.ok) {
    const errorBody = await response.text();
    console.error(`[telegram] ${method} failed [${response.status}]: ${errorBody}`);
    throw new Error(`Telegram ${method} failed [${response.status}]: ${errorBody}`);
  }

  const data = (await response.json()) as { ok: boolean; result?: T; description?: string };
  if (!data.ok) {
    console.error(`[telegram] ${method} returned not-ok: ${data.description}`);
    throw new Error(`Telegram ${method} error: ${data.description ?? "unknown"}`);
  }
  return data.result as T;
}

/** Fire-and-forget variant: never let a Telegram hiccup fail the webhook. */
export async function tryCall(method: string, body: Record<string, unknown> = {}) {
  try {
    return await callTelegram(method, body);
  } catch (error) {
    console.error(`[telegram] soft-fail on ${method}`, error);
    return null;
  }
}

export function keyboard(rows: InlineButton[][]) {
  return { inline_keyboard: rows };
}

export async function sendMessage(
  chatId: number | string,
  text: string,
  options: Record<string, unknown> = {},
) {
  return tryCall("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...options,
  });
}

export async function editMessage(
  chatId: number | string,
  messageId: number,
  text: string,
  options: Record<string, unknown> = {},
) {
  return tryCall("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...options,
  });
}

export async function answerCallback(id: string, text?: string, alert = false) {
  return tryCall("answerCallbackQuery", {
    callback_query_id: id,
    ...(text ? { text, show_alert: alert } : {}),
  });
}

export async function deleteMessage(chatId: number | string, messageId: number) {
  return tryCall("deleteMessage", { chat_id: chatId, message_id: messageId });
}

export async function restrictUser(chatId: number, userId: number, untilUnix: number) {
  return tryCall("restrictChatMember", {
    chat_id: chatId,
    user_id: userId,
    until_date: untilUnix,
    permissions: {
      can_send_messages: false,
      can_send_audios: false,
      can_send_documents: false,
      can_send_photos: false,
      can_send_videos: false,
      can_send_other_messages: false,
      can_add_web_page_previews: false,
    },
  });
}

export async function unrestrictUser(chatId: number, userId: number) {
  return tryCall("restrictChatMember", {
    chat_id: chatId,
    user_id: userId,
    permissions: {
      can_send_messages: true,
      can_send_audios: true,
      can_send_documents: true,
      can_send_photos: true,
      can_send_videos: true,
      can_send_other_messages: true,
      can_add_web_page_previews: true,
      can_invite_users: true,
    },
  });
}

export async function banUser(chatId: number, userId: number) {
  return tryCall("banChatMember", { chat_id: chatId, user_id: userId });
}

export async function unbanUser(chatId: number, userId: number) {
  return tryCall("unbanChatMember", { chat_id: chatId, user_id: userId, only_if_banned: true });
}

export async function kickUser(chatId: number, userId: number) {
  await tryCall("banChatMember", { chat_id: chatId, user_id: userId });
  return tryCall("unbanChatMember", { chat_id: chatId, user_id: userId, only_if_banned: true });
}

export function mention(userId: number, name: string) {
  const safe = name.replace(/[<>&]/g, "");
  return `<a href="tg://user?id=${userId}">${safe || "کاربر"}</a>`;
}

export function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function sendAudio(
  chatId: number | string,
  audio: string,
  options: Record<string, unknown> = {},
) {
  return callTelegram("sendAudio", {
    chat_id: chatId,
    audio,
    parse_mode: "HTML",
    ...options,
  });
}