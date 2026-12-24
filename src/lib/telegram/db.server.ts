// Server-only data access for the Telegram guardian bot.
// Uses the service-role client: these tables have RLS on with no policies,
// so they are unreachable from the browser by design.

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { normalizeRole, type Role } from "./roles";

// The generated Database type lags behind migrations; keep this layer loose
// but funnel every query through here so the surface stays small.
type Loose = {
  from: (table: string) => any;
  rpc: (fn: string, args?: Record<string, unknown>) => any;
};

export function db(): Loose {
  return supabaseAdmin as unknown as Loose;
}

export type GroupSettings = {
  chat_id: number;
  antispam_enabled: boolean;
  antiflood_enabled: boolean;
  antilink_enabled: boolean;
  antiraid_enabled: boolean;
  captcha_enabled: boolean;
  flood_limit: number;
  flood_window: number;
  max_warns: number;
  punish_action: string;
  mute_minutes: number;
  welcome_text: string | null;
  rules_text: string | null;
  locks: Record<string, boolean>;
  banned_words: string[];
  game_enabled: boolean;
  coop_mode: boolean;
  strict_mode: boolean;
  ai_enabled: boolean;
  ai_threshold: number;
  night_mode: boolean;
  service_clean: boolean;
  dj_only: boolean;
  max_queue: number;
};

export const DEFAULT_SETTINGS: Omit<GroupSettings, "chat_id"> = {
  antispam_enabled: true,
  antiflood_enabled: true,
  antilink_enabled: true,
  antiraid_enabled: true,
  captcha_enabled: true,
  flood_limit: 5,
  flood_window: 10,
  max_warns: 3,
  punish_action: "mute",
  mute_minutes: 60,
  welcome_text: null,
  rules_text: null,
  locks: {},
  banned_words: [],
  game_enabled: true,
  coop_mode: true,
  strict_mode: false,
  ai_enabled: true,
  ai_threshold: 0.75,
  night_mode: false,
  service_clean: true,
  dj_only: false,
  max_queue: 50,
};

export async function ensureGroup(chatId: number, title?: string, username?: string) {
  await db()
    .from("tg_groups")
    .upsert(
      {
        chat_id: chatId,
        title: title ?? null,
        username: username ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "chat_id" },
    );
}

export async function getSettings(chatId: number): Promise<GroupSettings> {
  const { data } = await db()
    .from("group_settings")
    .select("*")
    .eq("chat_id", chatId)
    .maybeSingle();
  if (data) return { ...DEFAULT_SETTINGS, ...data, locks: data.locks ?? {} } as GroupSettings;
  await db().from("group_settings").upsert({ chat_id: chatId }, { onConflict: "chat_id" });
  return { chat_id: chatId, ...DEFAULT_SETTINGS };
}

export async function updateSettings(chatId: number, patch: Record<string, unknown>) {
  await db()
    .from("group_settings")
    .upsert(
      { chat_id: chatId, ...patch, updated_at: new Date().toISOString() },
      { onConflict: "chat_id" },
    );
}

export async function isBotOwner(userId: number): Promise<Role | null> {
  const { data } = await db().from("bot_owners").select("role").eq("user_id", userId).maybeSingle();
  return data ? normalizeRole(data.role) : null;
}

export async function countBotOwners(): Promise<number> {
  const { count } = await db().from("bot_owners").select("user_id", { count: "exact", head: true });
  return count ?? 0;
}

export async function setBotOwner(userId: number, role: Role, username?: string | null) {
  await db()
    .from("bot_owners")
    .upsert({ user_id: userId, role, username: username ?? null }, { onConflict: "user_id" });
}

export async function removeBotOwner(userId: number) {
  await db().from("bot_owners").delete().eq("user_id", userId).eq("role", "CO_OWNER");
}

export type MemberRow = {
  chat_id: number;
  user_id: number;
  role: Role;
  first_name: string | null;
  username: string | null;
  warns: number;
  vc_warns: number;
  muted_until: string | null;
  reputation: number;
  messages_count: number;
  is_verified: boolean;
};

export async function ensureMember(
  chatId: number,
  userId: number,
  info: { first_name?: string | undefined; username?: string | undefined } = {},
): Promise<MemberRow> {
  const { data } = await db()
    .from("group_members")
    .select("*")
    .eq("chat_id", chatId)
    .eq("user_id", userId)
    .maybeSingle();

  if (data) {
    if (
      (info.first_name && info.first_name !== data.first_name) ||
      (info.username && info.username !== data.username)
    ) {
      await db()
        .from("group_members")
        .update({
          first_name: info.first_name ?? data.first_name,
          username: info.username ?? data.username,
        })
        .eq("chat_id", chatId)
        .eq("user_id", userId);
    }
    return { ...data, role: normalizeRole(data.role) } as MemberRow;
  }

  const row = {
    chat_id: chatId,
    user_id: userId,
    role: "MEMBER" as Role,
    first_name: info.first_name ?? null,
    username: info.username ?? null,
    warns: 0,
    vc_warns: 0,
    muted_until: null,
    reputation: 0,
    messages_count: 0,
    is_verified: false,
  };
  await db().from("group_members").upsert(row, { onConflict: "chat_id,user_id" });
  return row;
}

/** Effective role: bot-level ownership always wins over per-group role. */
export async function resolveRole(
  chatId: number,
  userId: number,
  info?: { first_name?: string | undefined; username?: string | undefined },
) {
  const ownerRole = await isBotOwner(userId);
  const member = await ensureMember(chatId, userId, info ?? {});
  if (ownerRole) return { role: ownerRole, member };
  return { role: member.role, member };
}

export async function setMemberRole(
  chatId: number,
  userId: number,
  role: Role,
  info: { first_name?: string | undefined; username?: string | undefined } = {},
) {
  await ensureMember(chatId, userId, info);
  await db()
    .from("group_members")
    .update({ role, updated_at: new Date().toISOString() })
    .eq("chat_id", chatId)
    .eq("user_id", userId);
}

export async function bumpMessageCount(chatId: number, userId: number) {
  const { data } = await db()
    .from("group_members")
    .select("messages_count, reputation")
    .eq("chat_id", chatId)
    .eq("user_id", userId)
    .maybeSingle();
  const count = (data?.messages_count ?? 0) + 1;
  await db()
    .from("group_members")
    .update({ messages_count: count, reputation: Math.floor(count / 10) })
    .eq("chat_id", chatId)
    .eq("user_id", userId);
}

export async function addWarn(chatId: number, userId: number): Promise<number> {
  const { data } = await db()
    .from("group_members")
    .select("warns")
    .eq("chat_id", chatId)
    .eq("user_id", userId)
    .maybeSingle();
  const warns = (data?.warns ?? 0) + 1;
  await db().from("group_members").update({ warns }).eq("chat_id", chatId).eq("user_id", userId);
  return warns;
}

export async function resetWarns(chatId: number, userId: number) {
  await db().from("group_members").update({ warns: 0 }).eq("chat_id", chatId).eq("user_id", userId);
}

export async function setMutedUntil(chatId: number, userId: number, until: Date | null) {
  await db()
    .from("group_members")
    .update({ muted_until: until ? until.toISOString() : null })
    .eq("chat_id", chatId)
    .eq("user_id", userId);
}

export async function logSecurityEvent(
  chatId: number,
  userId: number | null,
  kind: string,
  risk: number,
  detail: string,
  action: string,
) {
  await db()
    .from("security_events")
    .insert({
      chat_id: chatId,
      user_id: userId,
      kind,
      risk,
      detail: detail.slice(0, 500),
      action_taken: action,
    });
}

export async function listStaff(chatId: number) {
  const { data } = await db()
    .from("group_members")
    .select("user_id, first_name, username, role")
    .eq("chat_id", chatId)
    .in("role", ["GROUP_OWNER", "SUPER_ADMIN", "ADMIN", "MODERATOR", "VIP"]);
  return (data ?? []) as Array<Pick<MemberRow, "user_id" | "first_name" | "username" | "role">>;
}

export async function groupStats(chatId: number) {
  const members = await db()
    .from("group_members")
    .select("user_id", { count: "exact", head: true })
    .eq("chat_id", chatId);
  const events = await db()
    .from("security_events")
    .select("id", { count: "exact", head: true })
    .eq("chat_id", chatId)
    .gte("created_at", new Date(Date.now() - 86400000).toISOString());
  const tracks = await db()
    .from("media_queue")
    .select("id", { count: "exact", head: true })
    .eq("chat_id", chatId)
    .eq("status", "queued");
  return {
    members: members.count ?? 0,
    events24h: events.count ?? 0,
    queued: tracks.count ?? 0,
  };
}

/** Voice-chat warns escalate: 1 → warning, 2 → VC mute, 3 → group mute. */
export async function addVcWarn(chatId: number, userId: number): Promise<number> {
  const { data } = await db()
    .from("group_members")
    .select("vc_warns")
    .eq("chat_id", chatId)
    .eq("user_id", userId)
    .maybeSingle();
  const warns = (data?.vc_warns ?? 0) + 1;
  await db()
    .from("group_members")
    .update({ vc_warns: warns })
    .eq("chat_id", chatId)
    .eq("user_id", userId);
  return warns;
}

export async function resetVcWarns(chatId: number, userId: number) {
  await db()
    .from("group_members")
    .update({ vc_warns: 0 })
    .eq("chat_id", chatId)
    .eq("user_id", userId);
}

export async function topMembers(chatId: number, limit = 10) {
  const { data } = await db()
    .from("group_members")
    .select("user_id, first_name, messages_count, reputation")
    .eq("chat_id", chatId)
    .order("messages_count", { ascending: false })
    .limit(limit);
  return (data ?? []) as Array<{
    user_id: number;
    first_name: string | null;
    messages_count: number;
    reputation: number;
  }>;
}