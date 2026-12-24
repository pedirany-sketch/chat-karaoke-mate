// Security engine: anti-spam, anti-flood, anti-link, anti-raid, locks and a
// weighted risk score. Ported from BotGuardian Pro's security/* modules and made
// stateless-safe (all counters live in the database, not in worker memory).

import { db, getSettings, logSecurityEvent, type GroupSettings } from "./db.server";
import { aiModerate } from "./ai.server";

const URL_PATTERN = /(https?:\/\/\S+|www\.\S+|t\.me\/\S+|@[A-Za-z0-9_]{5,})/i;
const SHORTENERS = new Set([
  "bit.ly",
  "t.co",
  "goo.gl",
  "tinyurl.com",
  "cutt.ly",
  "rebrand.ly",
  "s.id",
  "shorturl.at",
  "is.gd",
]);
const ARABIC_HEAVY = /[\u0600-\u06FF]/g;
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/;

export const LOCK_TYPES = [
  "link",
  "forward",
  "photo",
  "video",
  "gif",
  "voice",
  "file",
  "sticker",
  "contact",
  "location",
  "poll",
  "mention",
  "hashtag",
  "inline",
  "edit",
  "join",
  "arabic",
  "invisible",
] as const;
export type LockType = (typeof LOCK_TYPES)[number];

export type MessageFacts = {
  chatId: number;
  userId: number;
  text: string;
  isForward: boolean;
  entities: string[];
  mediaKind: LockType | null;
  viaBot: boolean;
  isEdit: boolean;
};

export type Verdict = {
  risk: number;
  reasons: string[];
  action: "none" | "delete" | "warn" | "mute" | "ban";
};

function hashText(text: string) {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return String(hash);
}

function suspiciousLink(text: string) {
  const match = text.match(/(https?:\/\/[^\s]+|www\.[^\s]+|t\.me\/[^\s]+)/i);
  if (!match) return false;
  const raw = match[0];
  try {
    const parsed = new URL(raw.startsWith("http") ? raw : `http://${raw}`);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (SHORTENERS.has(host)) return true;
    if (
      host.endsWith("t.me") &&
      (parsed.pathname.includes("joinchat") || parsed.pathname.includes("+"))
    )
      return true;
  } catch {
    return true;
  }
  return false;
}

/** Records the message and returns how many the user sent inside the flood window. */
async function recordActivity(facts: MessageFacts, windowSec: number) {
  const since = new Date(Date.now() - windowSec * 1000).toISOString();
  const textHash = hashText(facts.text.trim().toLowerCase());

  await db().from("msg_activity").insert({
    chat_id: facts.chatId,
    user_id: facts.userId,
    text_hash: textHash,
  });

  const { data } = await db()
    .from("msg_activity")
    .select("text_hash, created_at")
    .eq("chat_id", facts.chatId)
    .eq("user_id", facts.userId)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(30);

  const rows = (data ?? []) as Array<{ text_hash: string }>;
  const duplicates =
    facts.text.trim().length > 0 ? rows.filter((r) => r.text_hash === textHash).length : 0;
  return { count: rows.length, duplicates };
}

export async function recordJoin(chatId: number, userId: number) {
  await db().from("member_joins").insert({ chat_id: chatId, user_id: userId });
}

export async function raidDetected(chatId: number, threshold = 5, windowSec = 15) {
  const since = new Date(Date.now() - windowSec * 1000).toISOString();
  const { count } = await db()
    .from("member_joins")
    .select("id", { count: "exact", head: true })
    .eq("chat_id", chatId)
    .gte("created_at", since);
  return (count ?? 0) >= threshold;
}

function lockViolation(settings: GroupSettings, facts: MessageFacts): string | null {
  const locks = settings.locks ?? {};
  const on = (key: LockType) => locks[key] === true;

  if (on("forward") && facts.isForward) return "forward";
  if (on("inline") && facts.viaBot) return "inline";
  if (on("edit") && facts.isEdit) return "edit";
  if (facts.mediaKind && on(facts.mediaKind)) return facts.mediaKind;
  if (on("link") && URL_PATTERN.test(facts.text)) return "link";
  if (on("mention") && facts.entities.includes("mention")) return "mention";
  if (on("hashtag") && facts.entities.includes("hashtag")) return "hashtag";
  if (on("invisible") && INVISIBLE.test(facts.text)) return "invisible";
  if (on("arabic")) {
    const arabic = facts.text.match(ARABIC_HEAVY)?.length ?? 0;
    if (arabic > 0 && arabic / Math.max(facts.text.length, 1) > 0.6) return "arabic";
  }
  return null;
}

/** Weighted risk engine — mirrors security/risk_engine with extra signals. */
export function calculateRisk(signals: {
  spam?: boolean;
  flood?: boolean;
  duplicate?: boolean;
  link?: boolean;
  raid?: boolean;
  banned?: boolean;
  lock?: boolean;
}) {
  let score = 0;
  if (signals.spam) score += 0.35;
  if (signals.flood) score += 0.25;
  if (signals.duplicate) score += 0.2;
  if (signals.link) score += 0.2;
  if (signals.raid) score += 0.6;
  if (signals.banned) score += 0.5;
  if (signals.lock) score += 0.3;
  return Math.min(score, 1);
}

export async function inspectMessage(facts: MessageFacts): Promise<Verdict> {
  const settings = await getSettings(facts.chatId);
  const reasons: string[] = [];
  const text = facts.text ?? "";
  const lower = text.toLowerCase();

  const lock = lockViolation(settings, facts);
  if (lock) reasons.push(`قفل «${lock}»`);

  const banned =
    settings.banned_words.length > 0 &&
    settings.banned_words.some(
      (word) => word.trim().length > 1 && lower.includes(word.trim().toLowerCase()),
    );
  if (banned) reasons.push("کلمهٔ ممنوعه");

  let flood = false;
  let duplicate = false;
  if (settings.antiflood_enabled || settings.antispam_enabled) {
    const activity = await recordActivity(facts, settings.flood_window);
    flood = settings.antiflood_enabled && activity.count > settings.flood_limit;
    duplicate = settings.antispam_enabled && activity.duplicates >= 3;
    if (flood) reasons.push(`فلاد (${activity.count} پیام در ${settings.flood_window} ثانیه)`);
    if (duplicate) reasons.push("پیام تکراری");
  }

  let spam = false;
  if (settings.antispam_enabled && text) {
    const shouty = text.length > 30 && (text.match(/!/g)?.length ?? 0) >= 5;
    const bareLink = URL_PATTERN.test(text) && text.trim().split(/\s+/).length < 4;
    const capsRatio = text.replace(/[^A-Za-z]/g, "").length
      ? (text.match(/[A-Z]/g)?.length ?? 0) / text.replace(/[^A-Za-z]/g, "").length
      : 0;
    spam = shouty || bareLink || (text.length > 40 && capsRatio > 0.8);
    if (spam) reasons.push("الگوی اسپم");
  }

  let link = false;
  if (settings.antilink_enabled && text) {
    link = suspiciousLink(text);
    if (link) reasons.push("لینک مشکوک");
  }

  const raid = settings.antiraid_enabled ? await raidDetected(facts.chatId) : false;
  if (raid) reasons.push("هجوم عضوگیری");

  let risk = calculateRisk({ spam, flood, duplicate, link, raid, banned, lock: Boolean(lock) });

  // Semantic layer: catches scams/insults that no regex can describe.
  if (settings.ai_enabled && risk < 0.8 && text.trim().length >= 12 && !facts.isEdit) {
    const verdict = await aiModerate(text);
    if (verdict && verdict.score >= Number(settings.ai_threshold ?? 0.75)) {
      risk = Math.min(1, Math.max(risk, verdict.score));
      reasons.push(`تشخیص هوشمند: ${verdict.reason}`);
    }
  }

  // Night mode makes the group much less tolerant between 00:00 and 07:00 Tehran.
  if (settings.night_mode) {
    const tehranHour = Number(
      new Intl.DateTimeFormat("en-US", {
        hour: "2-digit",
        hour12: false,
        timeZone: "Asia/Tehran",
      }).format(new Date()),
    );
    if (tehranHour < 7) risk = Math.min(1, risk * 1.4);
  }
  if (settings.strict_mode) risk = Math.min(1, risk * 1.35);

  const escalate = settings.strict_mode ? 0.65 : 0.8;
  const warnAt = settings.strict_mode ? 0.3 : 0.45;

  let action: Verdict["action"] = "none";
  if (risk >= escalate) action = settings.punish_action === "ban" ? "ban" : "mute";
  else if (risk >= warnAt) action = "warn";
  else if (risk > 0) action = "delete";

  if (action !== "none") {
    await logSecurityEvent(
      facts.chatId,
      facts.userId,
      reasons[0] ?? "risk",
      risk,
      reasons.join("، "),
      action,
    );
  }

  return { risk, reasons, action };
}

export async function recentEvents(chatId: number, limit = 8) {
  const { data } = await db()
    .from("security_events")
    .select("kind, risk, action_taken, created_at")
    .eq("chat_id", chatId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as Array<{
    kind: string;
    risk: number;
    action_taken: string;
    created_at: string;
  }>;
}

/** Housekeeping so activity rows do not grow without bound. */
export async function pruneActivity() {
  const cutoff = new Date(Date.now() - 3600_000).toISOString();
  await db().from("msg_activity").delete().lt("created_at", cutoff);
  await db().from("member_joins").delete().lt("created_at", cutoff);
}