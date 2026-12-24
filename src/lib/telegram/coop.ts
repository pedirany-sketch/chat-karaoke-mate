// Co-operation layer with the primary group bot (@pediranybot).
// This bot is the *assistant*: on shared command names it only answers when it
// is addressed explicitly, so the two bots never reply to the same message.

export const BOT_USERNAME = "Pedimusic_bot";
export const PARTNER_BOT = "pediranybot";

/** Command names the primary bot also owns — require explicit addressing. */
export const SHARED_COMMANDS = new Set([
  "start",
  "help",
  "panel",
  "rules",
  "setrules",
  "setwelcome",
  "ban",
  "unban",
  "kick",
  "mute",
  "unmute",
  "warn",
  "unwarn",
  "purge",
  "lock",
  "unlock",
  "filter",
  "unfilter",
  "info",
  "stats",
  "staff",
  "id",
  "pin",
  "unpin",
]);

/** Persian / alternative spellings → canonical command. */
export const ALIASES: Record<string, string> = {
  پخش: "play",
  بزن: "play",
  آهنگ: "play",
  توقف: "pause",
  ادامه: "resume",
  بعدی: "skip",
  رد: "skip",
  خاموش: "stop",
  صف: "queue",
  الان: "np",
  صدا: "volume",
  تکرار: "repeat",
  قاطی: "shuffle",
  پاک: "clear",
  اکولایزر: "eq",
  تم: "theme",
  پنل: "mpanel",
  پلیر: "mplayer",
  بازی: "game",
  رکورد: "top",
  اخطار: "warn",
  سکوت: "mute",
  بیصدا: "vmute",
  راهنما: "mhelp",
  قوانین: "rules",
  من: "me",
  بپرس: "ask",
};

export type ParsedCommand = {
  command: string;
  args: string[];
  rest: string;
  /** Addressed to this bot specifically (`/cmd@bot`, `!cmd`, or a Persian alias). */
  explicit: boolean;
};

export function parseCommand(text: string, username: string | string[] = BOT_USERNAME): ParsedCommand | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const [rawHead, ...args] = trimmed.split(/\s+/);
  const head = rawHead!;
  const rest = args.join(" ");

  const prefix = head[0]!;
  const isSlash = prefix === "/";
  const isBang = prefix === "!" || prefix === "." || prefix === "#";

  if (isSlash || isBang) {
    const [name, mentioned] = head.slice(1).toLowerCase().split("@");
    const usernames = (Array.isArray(username) ? username : [username]).map((value) => value.toLowerCase());
    if (mentioned && !usernames.includes(mentioned)) return null; // addressed to another bot
    const canonical = ALIASES[name ?? ""] ?? name ?? "";
    if (!canonical) return null;
    return { command: canonical, args, rest, explicit: isBang || Boolean(mentioned) };
  }

  // Bare Persian keyword ("پخش شادمهر")
  const alias = ALIASES[head];
  if (alias) return { command: alias, args, rest, explicit: true };

  return null;
}

/**
 * In co-op mode the assistant stays silent on shared command names unless the
 * user addressed it directly. Bot-specific commands always work.
 */
export function shouldHandle(parsed: ParsedCommand, coopMode: boolean, isGroup: boolean) {
  if (!isGroup || !coopMode) return true;
  if (!SHARED_COMMANDS.has(parsed.command)) return true;
  return parsed.explicit;
}

export const COOP_NOTE = [
  `<b>🤝 حالت همکاری با @${PARTNER_BOT}</b>`,
  "",
  `در گروه، دستورهای مشترک (مثل <code>/ban</code>، <code>/mute</code>، <code>/help</code>) را ربات اصلی جواب می‌دهد.`,
  `برای اینکه من جواب بدهم یکی از این سه راه:`,
  `• <code>/ban@${BOT_USERNAME}</code>`,
  "• با علامت تعجب: <code>!ban</code>",
  "• یا کلمهٔ فارسی: <code>سکوت</code>",
  "",
  "دستورهای اختصاصی من (پلیر، اکولایزر، تم، ویس‌چت، بازی) همیشه بدون پیشوند کار می‌کنند.",
  "با <code>/coop off</code> می‌توانید حالت همکاری را خاموش کنید تا من به همهٔ دستورها جواب بدهم.",
].join("\n");