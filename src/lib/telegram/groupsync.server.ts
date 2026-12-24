// Auto-detect group owner/admins when the bot joins, and bring in the voice assistant.
import { setMemberRole } from "./db.server";
import { tryCall } from "./tg.server";
import { inviteAssistant } from "./assistant.server";

type Admin = { status: string; user: { id: number; is_bot?: boolean; first_name?: string; username?: string } };

export async function syncGroupStaff(chatId: number) {
  const res = (await tryCall("getChatAdministrators", { chat_id: chatId })) as
    | { ok?: boolean; result?: Admin[] }
    | Admin[]
    | null;
  const list: Admin[] = Array.isArray(res) ? res : (res?.result ?? []);
  let owner: number | null = null;
  let admins = 0;
  for (const a of list) {
    if (a.user.is_bot) continue;
    const role = a.status === "creator" ? "GROUP_OWNER" : "ADMIN";
    if (role === "GROUP_OWNER") owner = a.user.id;
    else admins++;
    await setMemberRole(chatId, a.user.id, role, {
      first_name: a.user.first_name,
      username: a.user.username,
    });
  }
  return { owner, admins };
}

export async function onBotJoined(chatId: number) {
  const staff = await syncGroupStaff(chatId);
  const assistant = await inviteAssistant(chatId).catch(() => null);
  return { ...staff, assistant: assistant?.status ?? "error" };
}