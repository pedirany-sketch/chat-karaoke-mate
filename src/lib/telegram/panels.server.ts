// Panel rendering: one dedicated panel per access tier.
// Bot owner → bot-wide control | Group owner → everything in the group
// Super admin → moderation + security + full media | Admin → moderation + media
// Moderator → light moderation | VIP → requests | Member → game only

import { hasPermission, normalizeRole, ROLE_LABEL_FA, type Role } from "./roles";
import { getSettings, groupStats } from "./db.server";
import { getCurrent, getQueue, getState, formatDuration } from "./player.server";
import {
  EQ_PRESETS,
  eqVisual,
  findEq,
  findLights,
  findTheme,
  LIGHT_SHOWS,
  lightsFrame,
  spectrum,
  themedBar,
  THEMES,
} from "./audio";
import { recentEvents } from "./security.server";
import { BOT_USERNAME, PARTNER_BOT } from "./coop";
import type { InlineButton } from "./tg.server";

export const APP_URL = "https://chat-karaoke-mate.lovable.app";

export const DIV = "━━━━━━━━━━━━━━━━━━━";

export function gameButton(token: string, privateChat: boolean): InlineButton {
  const url = `${APP_URL}/game?t=${token}`;
  return privateChat
    ? { text: "🛩 بازی هواپیما · Atari Game", web_app: { url } }
    : { text: "🛩 بازی هواپیما · Atari Game", url };
}

export function panelTitle(role: Role) {
  const r = normalizeRole(role);
  if (r === "BOT_OWNER") return "👑 پنل مالک ربات · Bot Owner";
  if (r === "CO_OWNER") return "👑 پنل هم‌مالک · Co-Owner";
  if (r === "GROUP_OWNER") return "🏛 پنل مدیر گروه · Group Owner";
  if (r === "SUPER_ADMIN") return "⭐ پنل ادمین ارشد · Super Admin";
  if (r === "ADMIN") return "🛡 پنل ادمین · Admin";
  if (r === "MODERATOR") return "🧹 پنل ناظر · Moderator";
  if (r === "VIP") return "💎 پنل کاربر ویژه · VIP";
  return "🎮 پنل کاربر · Member";
}

export function panelKeyboardFor(role: Role): InlineButton[][] {
  const rows: InlineButton[][] = [];
  const r = normalizeRole(role);

  rows.push([
    { text: "🎵 مدیا پلیر · Player", callback_data: "panel:player" },
    { text: "🛩 بازی · Game", callback_data: "panel:game" },
  ]);
  rows.push([
    { text: "🎚 اکولایزر · EQ", callback_data: "panel:eq" },
    { text: "🎨 تم · Theme", callback_data: "panel:theme" },
  ]);

  if (hasPermission(r, "media.control")) {
    rows.push([{ text: "🎙 ویس‌چت · Voice Chat", callback_data: "panel:vc" }]);
  }
  if (hasPermission(r, "mod.warn")) {
    rows.push([
      { text: "🛡 مدیریت · Moderation", callback_data: "panel:mod" },
      { text: "📊 آمار · Stats", callback_data: "panel:stats" },
    ]);
  }
  if (hasPermission(r, "security")) {
    rows.push([{ text: "🔐 امنیت · Security", callback_data: "panel:security" }]);
  }
  if (hasPermission(r, "locks")) {
    rows.push([{ text: "🔒 قفل‌ها · Locks", callback_data: "panel:locks" }]);
  }
  if (hasPermission(r, "manage_admins")) {
    rows.push([{ text: "👥 ادمین‌ها · Admins", callback_data: "panel:admins" }]);
  }
  if (hasPermission(r, "all")) {
    rows.push([{ text: "👑 مالک ربات · Owner", callback_data: "panel:owner" }]);
  }
  rows.push([
    { text: "📖 راهنما · Help", callback_data: "panel:help" },
    { text: "🤝 همکاری · Co-op", callback_data: "panel:coop" },
  ]);
  return rows;
}

export async function renderMainPanel(chatId: number, role: Role, name: string) {
  const stats = await groupStats(chatId);
  const state = await getState(chatId);
  const current = await getCurrent(chatId);
  const r = normalizeRole(role);
  const lines = [
    `<b>${panelTitle(r)}</b>`,
    `<i>@${BOT_USERNAME} · assistant of @${PARTNER_BOT}</i>`,
    DIV,
    `👤 ${name}`,
    `🎫 سطح دسترسی · Access: <b>${ROLE_LABEL_FA[r]}</b>`,
    DIV,
    `👥 اعضا · Members: <b>${stats.members}</b>`,
    `🛡 رویداد ۲۴ساعت · Events: <b>${stats.events24h}</b>`,
    `🎵 اکنون · Now: <b>${current ? current.title : "—"}</b>`,
    `📃 صف · Queue: <b>${stats.queued}</b>`,
    `🎚 ${findEq(state.eq_preset).label} · 🎨 ${findTheme(state.theme).label}`,
    DIV,
  ];
  if (r === "MEMBER") {
    lines.push(
      "🎮 شما فقط به بازی هواپیمای آتاری دسترسی دارید.",
      "<i>Members can only access the Atari plane game.</i>",
    );
  }
  if (r === "VIP") {
    lines.push("💎 می‌توانید آهنگ درخواست بدهید و بازی کنید.", "<i>You can request songs and play.</i>");
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------- player

export async function renderPlayerPanel(chatId: number) {
  const state = await getState(chatId);
  const current = await getCurrent(chatId);
  const queue = await getQueue(chatId, 8);
  const theme = findTheme(state.theme);
  const eq = findEq(state.eq_preset);

  const statusLabel: Record<string, string> = {
    idle: "بیکار · Idle",
    playing: "در حال پخش · Playing",
    paused: "توقف موقت · Paused",
    buffering: "بافر · Buffering",
    stopped: "خاموش · Stopped",
  };
  const repeatLabel: Record<string, string> = {
    off: "خاموش · Off",
    one: "تک‌آهنگ · One",
    all: "کل صف · All",
  };

  const lines = [`${theme.emoji} <b>مدیا پلیر · ${theme.label} Player</b>`];
  if (theme.frame[0]) lines.push(`<code>${theme.frame[0]}</code>`);

  if (current) {
    lines.push(
      "",
      `${theme.accent} <b>${current.title}</b>`,
      `<code>${themedBar(theme, state.position_sec, current.duration_sec)}</code>`,
      `⏱ ${formatDuration(state.position_sec)} / ${formatDuration(current.duration_sec)}   👤 ${current.requested_by_name ?? "-"}`,
    );
    if (state.status === "playing") {
      lines.push(`<code>${spectrum(state.position_sec)}</code>`);
      if (state.lights && state.lights !== "off")
        lines.push(lightsFrame(state.lights, state.position_sec));
    }
  } else {
    lines.push(
      "",
      "🎧 چیزی در حال پخش نیست.",
      "<i>Nothing playing — try</i> <code>/play &lt;song&gt;</code>",
    );
  }

  lines.push(
    DIV,
    `▶️ ${statusLabel[state.status] ?? state.status}`,
    `🔊 ${state.volume}%   🔁 ${repeatLabel[state.repeat_mode]}   🔀 ${state.shuffle ? "روشن · On" : "خاموش · Off"}`,
    `🎚 ${eq.emoji} ${eq.label}   🎛 بیس ${state.bass > 0 ? "+" : ""}${state.bass}   ⏩ ${Number(state.speed).toFixed(2)}x`,
    `💡 رقص نور · Light show: ${findLights(state.lights).emoji} ${findLights(state.lights).label}`,
    `🎙 ویس‌چت · VC: ${state.vc_muted ? "🔇 mute all" : "🔊 open"}   📡 استریمر · Streamer: ${
      state.worker_seen_at && Date.now() - Date.parse(state.worker_seen_at) < 60000
        ? "🟢 online"
        : "🔴 offline — پخش داخل چت · in-chat playback"
    }`,
  );

  if (queue.length) {
    lines.push(DIV, "<b>📃 صف پخش · Queue</b>");
    queue.forEach((t, i) =>
      lines.push(`<code>${i + 1}.</code> ${t.title} <i>(${formatDuration(t.duration_sec)})</i>`),
    );
  }
  if (theme.frame[1]) lines.push(`<code>${theme.frame[1]}</code>`);
  return lines.join("\n");
}

export function mobilePlayerButton(chatId?: number): InlineButton[] {
  if (!chatId) return [];
  return [{ text: "📱 پنل موبایل پخش · Mobile Player", url: `${APP_URL}/m?chat=${chatId}` }];
}

export function playerKeyboard(canControl: boolean, chatId?: number): InlineButton[][] {
  const mobile = mobilePlayerButton(chatId);
  if (!canControl) {
    return [
      [
        { text: "🔄 بروزرسانی · Refresh", callback_data: "mus:refresh" },
        { text: "⬅️ بازگشت · Back", callback_data: "panel:main" },
      ],
    ];
  }
  return [
    [
      { text: "⏮ ۱۰ث", callback_data: "mus:back10" },
      { text: "▶️", callback_data: "mus:resume" },
      { text: "⏸", callback_data: "mus:pause" },
      { text: "⏭", callback_data: "mus:skip" },
      { text: "⏩ ۱۰ث", callback_data: "mus:fwd10" },
    ],
    [
      { text: "🔉", callback_data: "mus:voldown" },
      { text: "🔊", callback_data: "mus:volup" },
      { text: "🔁", callback_data: "mus:repeat" },
      { text: "🔀", callback_data: "mus:shuffle" },
      { text: "⏹", callback_data: "mus:stop" },
    ],
    [
      { text: "🎚 EQ", callback_data: "panel:eq" },
      { text: "🎨 Theme", callback_data: "panel:theme" },
      { text: "🎙 VC", callback_data: "panel:vc" },
    ],
    [
      { text: "🧹 پاک کردن صف · Clear", callback_data: "mus:clear" },
      { text: "🔄 بروزرسانی · Refresh", callback_data: "mus:refresh" },
    ],
    [
      { text: "💡 رقص نور · Lights", callback_data: "panel:lights" },
      { text: "🎚 اکولایزر · EQ", callback_data: "panel:eq" },
    ],
    ...(mobile.length ? [mobile] : []),
    [{ text: "⬅️ بازگشت · Back", callback_data: "panel:main" }],
  ];
}

// ---------------------------------------------------------------- lights

export async function renderLightsPanel(chatId: number) {
  const state = await getState(chatId);
  const show = findLights(state.lights);
  const preview = show.frames.map((_, i) => lightsFrame(show.id, i)).join("\n");
  return [
    "<b>💡 رقص نور · Light Show</b>",
    DIV,
    `الگوی فعال · Active: <b>${show.emoji} ${show.label}</b>`,
    "",
    preview,
    "",
    "نورها با ریتم پخش در پنل حرکت می‌کنند.",
    "<i>Lights animate with playback inside the player panel.</i>",
  ].join("\n");
}

export async function lightsKeyboard(chatId: number): Promise<InlineButton[][]> {
  const state = await getState(chatId);
  const rows: InlineButton[][] = [];
  for (let i = 0; i < LIGHT_SHOWS.length; i += 2) {
    rows.push(
      LIGHT_SHOWS.slice(i, i + 2).map((l) => ({
        text: `${l.id === (state.lights || "off") ? "✅" : l.emoji} ${l.label}`,
        callback_data: `lights:set:${l.id}`,
      })),
    );
  }
  rows.push([
    { text: "🎵 پلیر · Player", callback_data: "panel:player" },
    { text: "⬅️ بازگشت · Back", callback_data: "panel:main" },
  ]);
  return rows;
}

export async function renderEqPanel(chatId: number) {
  const state = await getState(chatId);
  const eq = findEq(state.eq_preset);
  return [
    "<b>🎚 اکولایزر گرافیکی</b>",
    "",
    `پریست فعال: <b>${eq.emoji} ${eq.label}</b>`,
    `<code>${eqVisual(eq.id, state.bass)}</code>`,
    "",
    `🎛 تقویت بیس: <b>${state.bass > 0 ? "+" : ""}${state.bass} dB</b>`,
    `⏩ سرعت پخش: <b>${Number(state.speed).toFixed(2)}x</b>`,
    "",
    "تنظیمات بلافاصله روی استریم ویس‌چت اعمال می‌شود.",
  ].join("\n");
}

export async function eqKeyboard(chatId: number): Promise<InlineButton[][]> {
  const state = await getState(chatId);
  const rows: InlineButton[][] = [];
  for (let i = 0; i < EQ_PRESETS.length; i += 3) {
    rows.push(
      EQ_PRESETS.slice(i, i + 3).map((p) => ({
        text: `${p.id === state.eq_preset ? "✅" : p.emoji} ${p.label}`,
        callback_data: `eq:set:${p.id}`,
      })),
    );
  }
  rows.push([
    { text: "🎛 بیس −", callback_data: "eq:bass:-2" },
    { text: `${state.bass > 0 ? "+" : ""}${state.bass} dB`, callback_data: "eq:noop" },
    { text: "🎛 بیس +", callback_data: "eq:bass:2" },
  ]);
  rows.push([
    { text: "🐢 کندتر", callback_data: "eq:speed:-0.1" },
    { text: `${Number(state.speed).toFixed(2)}x`, callback_data: "eq:noop" },
    { text: "🐇 تندتر", callback_data: "eq:speed:0.1" },
  ]);
  rows.push([
    { text: "🎵 پلیر", callback_data: "panel:player" },
    { text: "⬅️ بازگشت", callback_data: "panel:main" },
  ]);
  return rows;
}

export async function renderThemePanel(chatId: number) {
  const state = await getState(chatId);
  const theme = findTheme(state.theme);
  return [
    "<b>🎨 تم مدیا پلیر</b>",
    "",
    `تم فعال: <b>${theme.emoji} ${theme.label}</b>`,
    `<code>${themedBar(theme, 40, 100)}</code>`,
    "",
    "تم روی ظاهر پنل پخش در همین گروه اعمال می‌شود.",
  ].join("\n");
}

export async function themeKeyboard(chatId: number): Promise<InlineButton[][]> {
  const state = await getState(chatId);
  const rows: InlineButton[][] = [];
  for (let i = 0; i < THEMES.length; i += 2) {
    rows.push(
      THEMES.slice(i, i + 2).map((t) => ({
        text: `${t.id === state.theme ? "✅" : t.emoji} ${t.label}`,
        callback_data: `theme:set:${t.id}`,
      })),
    );
  }
  rows.push([
    { text: "🎵 پلیر", callback_data: "panel:player" },
    { text: "⬅️ بازگشت", callback_data: "panel:main" },
  ]);
  return rows;
}

export async function renderVcPanel(chatId: number) {
  const state = await getState(chatId);
  return [
    "<b>🎙 کنترل ویس‌چت</b>",
    "",
    `وضعیت ویس‌چت: ${state.vc_muted ? "🔇 همهٔ کاربران بی‌صدا" : "🔊 آزاد"}`,
    `استریمر: ${state.worker_seen_at && Date.now() - Date.parse(state.worker_seen_at) < 60000 ? "🟢 آنلاین" : "🔴 آفلاین"}`,
    "",
    "برای بی‌صدا کردن یک نفر در ویس‌چت روی پیامش ریپلای کنید و بزنید:",
    "<code>/vmute</code> — سیستم سه‌اخطاره:",
    "۱️⃣ اخطار  ۲️⃣ بی‌صدا در ویس‌چت  ۳️⃣ سکوت کامل در گروه",
    "<code>/vunmute</code> برای برداشتن، <code>/vwarns</code> برای دیدن اخطارها.",
  ].join("\n");
}

export async function vcKeyboard(chatId: number): Promise<InlineButton[][]> {
  const state = await getState(chatId);
  return [
    [
      { text: "📞 ورود به ویس", callback_data: "vc:join" },
      { text: "📴 خروج از ویس", callback_data: "vc:leave" },
    ],
    [
      {
        text: state.vc_muted ? "🔊 باز کردن همه" : "🔇 بی‌صدا کردن همه",
        callback_data: state.vc_muted ? "vc:unmute_all" : "vc:mute_all",
      },
    ],
    [
      { text: "🎵 پلیر", callback_data: "panel:player" },
      { text: "⬅️ بازگشت", callback_data: "panel:main" },
    ],
  ];
}

// ---------------------------------------------------------------- security

export async function renderSecurityPanel(chatId: number) {
  const s = await getSettings(chatId);
  const events = await recentEvents(chatId, 5);
  const flag = (v: boolean) => (v ? "🟢 روشن" : "🔴 خاموش");
  const lines = [
    "<b>🔐 پنل امنیت پیشرفته</b>",
    "",
    `ضد اسپم: ${flag(s.antispam_enabled)}`,
    `ضد فلاد: ${flag(s.antiflood_enabled)} (${s.flood_limit} پیام / ${s.flood_window} ثانیه)`,
    `ضد لینک: ${flag(s.antilink_enabled)}`,
    `ضد هجوم: ${flag(s.antiraid_enabled)}`,
    `کپچای ورود: ${flag(s.captcha_enabled)}`,
    `🤖 تشخیص هوشمند (AI): ${flag(s.ai_enabled)} — آستانه ${Math.round(Number(s.ai_threshold) * 100)}%`,
    `🚨 حالت سخت‌گیرانه: ${flag(s.strict_mode)}`,
    `🌙 حالت شب (۰۰ تا ۰۷): ${flag(s.night_mode)}`,
    `🧽 پاکسازی پیام‌های سرویس: ${flag(s.service_clean)}`,
    `حداکثر اخطار: <b>${s.max_warns}</b> | تنبیه: <b>${s.punish_action === "ban" ? "بن" : "سکوت"}</b>`,
    `کلمات ممنوعه: <b>${s.banned_words.length}</b>`,
  ];
  if (events.length) {
    lines.push("", "<b>آخرین رویدادها:</b>");
    events.forEach((e) =>
      lines.push(`• ${e.kind} — ریسک ${Math.round(Number(e.risk) * 100)}% → ${e.action_taken}`),
    );
  }
  return lines.join("\n");
}

export async function securityKeyboard(chatId: number): Promise<InlineButton[][]> {
  const s = await getSettings(chatId);
  const t = (on: boolean) => (on ? "🟢" : "🔴");
  return [
    [
      { text: `${t(s.antispam_enabled)} ضد اسپم`, callback_data: "sec:toggle:antispam_enabled" },
      { text: `${t(s.antiflood_enabled)} ضد فلاد`, callback_data: "sec:toggle:antiflood_enabled" },
    ],
    [
      { text: `${t(s.antilink_enabled)} ضد لینک`, callback_data: "sec:toggle:antilink_enabled" },
      { text: `${t(s.antiraid_enabled)} ضد هجوم`, callback_data: "sec:toggle:antiraid_enabled" },
    ],
    [
      { text: `${t(s.captcha_enabled)} کپچا`, callback_data: "sec:toggle:captcha_enabled" },
      { text: `${t(s.ai_enabled)} هوش مصنوعی`, callback_data: "sec:toggle:ai_enabled" },
    ],
    [
      { text: `${t(s.strict_mode)} سخت‌گیرانه`, callback_data: "sec:toggle:strict_mode" },
      { text: `${t(s.night_mode)} حالت شب`, callback_data: "sec:toggle:night_mode" },
    ],
    [
      { text: `${t(s.service_clean)} پاکسازی سرویس`, callback_data: "sec:toggle:service_clean" },
      { text: `تنبیه: ${s.punish_action === "ban" ? "بن" : "سکوت"}`, callback_data: "sec:punish" },
    ],
    [
      { text: "➖ فلاد", callback_data: "sec:flood:-1" },
      { text: `${s.flood_limit}`, callback_data: "sec:noop" },
      { text: "➕ فلاد", callback_data: "sec:flood:1" },
    ],
    [
      { text: "➖ اخطار", callback_data: "sec:warns:-1" },
      { text: `${s.max_warns}`, callback_data: "sec:noop" },
      { text: "➕ اخطار", callback_data: "sec:warns:1" },
    ],
    [{ text: "⬅️ بازگشت", callback_data: "panel:main" }],
  ];
}

export async function renderLocksPanel(chatId: number) {
  const s = await getSettings(chatId);
  const active = Object.entries(s.locks ?? {})
    .filter(([, v]) => v)
    .map(([k]) => k);
  return [
    "<b>🔒 قفل‌های گروه</b>",
    "",
    active.length ? `فعال: ${active.join("، ")}` : "هیچ قفلی فعال نیست.",
    "",
    "برای تغییر روی دکمه‌ها بزنید یا از <code>/lock link</code> و <code>/unlock link</code> استفاده کنید.",
  ].join("\n");
}

export async function locksKeyboard(chatId: number): Promise<InlineButton[][]> {
  const s = await getSettings(chatId);
  const items = [
    "link",
    "forward",
    "photo",
    "video",
    "gif",
    "voice",
    "file",
    "sticker",
    "mention",
    "hashtag",
    "arabic",
    "invisible",
    "contact",
    "location",
    "poll",
    "inline",
    "edit",
    "join",
  ];
  const rows: InlineButton[][] = [];
  for (let i = 0; i < items.length; i += 3) {
    rows.push(
      items.slice(i, i + 3).map((key) => ({
        text: `${s.locks?.[key] ? "🔒" : "🔓"} ${key}`,
        callback_data: `lock:${key}`,
      })),
    );
  }
  rows.push([
    { text: "🔒 قفل کامل", callback_data: "lock:all" },
    { text: "🔓 باز کردن همه", callback_data: "lock:none" },
  ]);
  rows.push([{ text: "⬅️ بازگشت", callback_data: "panel:main" }]);
  return rows;
}

export function modKeyboard(): InlineButton[][] {
  return [
    [
      { text: "📋 کادر مدیریت", callback_data: "mod:staff" },
      { text: "📊 آمار", callback_data: "panel:stats" },
    ],
    [
      { text: "🏆 فعال‌ترین اعضا", callback_data: "mod:active" },
      { text: "🕵️ رویدادهای امنیتی", callback_data: "mod:events" },
    ],
    [{ text: "⬅️ بازگشت", callback_data: "panel:main" }],
  ];
}

export function adminsKeyboard(): InlineButton[][] {
  return [
    [
      { text: "⭐ ادمین ارشد", callback_data: "role:SUPER_ADMIN" },
      { text: "🛡 ادمین", callback_data: "role:ADMIN" },
    ],
    [
      { text: "🧹 ناظر", callback_data: "role:MODERATOR" },
      { text: "💎 کاربر ویژه", callback_data: "role:VIP" },
    ],
    [
      { text: "👤 عضو عادی", callback_data: "role:MEMBER" },
      { text: "📋 کادر فعلی", callback_data: "mod:staff" },
    ],
    [{ text: "⬅️ بازگشت", callback_data: "panel:main" }],
  ];
}

export function ownerKeyboard(): InlineButton[][] {
  return [
    [
      { text: "🏛 ثبت مدیر گروه", callback_data: "own:setgroupowner" },
      { text: "🤝 هم‌مالک", callback_data: "own:coowner" },
    ],
    [
      { text: "🔐 کلید استریمر", callback_data: "own:workerkey" },
      { text: "🌐 لیست گروه‌ها", callback_data: "own:groups" },
    ],
    [
      { text: "📢 پیام همگانی", callback_data: "own:broadcast" },
      { text: "🤝 حالت همکاری", callback_data: "panel:coop" },
    ],
    [{ text: "⬅️ بازگشت", callback_data: "panel:main" }],
  ];
}

// ---------------------------------------------------------------- help texts

export const MOD_HELP = [
  "<b>🛡 دستورات مدیریتی · Moderation</b>",
  DIV,
  "روی پیام کاربر ریپلای کنید · Reply to a user:",
  "<code>!warn</code> اخطار/warn | <code>!unwarn</code> حذف اخطار/unwarn",
  "<code>!mute 60</code> سکوت/mute (min) | <code>!unmute</code>",
  "<code>!kick</code> اخراج/kick | <code>!ban</code> بن/ban | <code>!unban</code>",
  "<code>!purge</code> پاکسازی/purge | <code>!info</code> اطلاعات/info",
  "<code>/vmute</code> بی‌صدا در ویس/voice mute | <code>/vunmute</code>",
  "<code>/setrole ADMIN</code> تعیین نقش/set role",
].join("\n");

export const PLAYER_HELP = [
  "<b>🎵 مدیا پلیر پیشرفته · Advanced Media Player</b>",
  DIV,
  "<code>/play &lt;name|link&gt;</code> — پخش یا افزودن به صف · play / enqueue",
  "<code>/playnext</code> — پخش بعدی · play next",
  "<code>/pause /resume /skip /stop</code> — کنترل پخش · playback control",
  "<code>/queue</code> صف·queue | <code>/np</code> اکنون·now | <code>/jump 3</code> پرش·jump",
  "<code>/remove 2</code> حذف·remove | <code>/clear</code> خالی کردن·clear",
  "<code>/volume 70</code> صدا·volume | <code>/repeat</code> | <code>/shuffle</code> | <code>/seek 30</code>",
  "<code>/eq bass</code> اکولایزر·equalizer | <code>/theme fire</code> تم·theme",
  "<code>/speed 1.25</code> سرعت·speed | <code>/bass 4</code> بیس·bass boost",
  "<code>/vc join</code> ورود به ویس·join VC | <code>/vc leave</code> خروج·leave",
  "<code>/vmuteall</code> · <code>/vunmuteall</code> — بی‌صدا کردن همه·mute everyone",
  "<code>/djonly on</code> — فقط ادمین آهنگ بدهد·admins only",
  "<code>/lights disco</code> — رقص نور·light show | <code>/lights off</code>",
  "<code>/lyrics</code> · <code>/suggest</code> — با هوش مصنوعی·AI powered",
  "<code>/ask …</code> دستیار·assistant | <code>/grok …</code> هوش مصنوعی گرگ·Grok AI",
].join("\n");

export const HELP_TEXT = [
  `<b>🤖 @${BOT_USERNAME} — نگهبان + مدیا پلیر · Guardian &amp; Player</b>`,
  `<i>ربات کمکی گروه، همکار @${PARTNER_BOT} · assistant bot</i>`,
  DIV,
  "<b>عمومی · General</b>",
  "<code>/mpanel</code> پنل من·my panel | <code>/mhelp</code> راهنما·help | <code>/me</code> وضعیت·status",
  "<code>/game</code> بازی هواپیما·plane game | <code>/top</code> رکوردها·leaderboard | <code>/ask …</code> دستیار·AI ask",
  "",
  PLAYER_HELP,
  "",
  "<b>مدیریت · Moderation</b> (ادمین به بالا · admin+)",
  "<code>!warn !mute !unmute !kick !ban !unban !purge /setrole /vmute</code>",
  "",
  "<b>امنیت · Security</b> (ادمین ارشد به بالا · super admin+)",
  "<code>/security</code> | <code>/lock &lt;type&gt;</code> | <code>/unlock &lt;type&gt;</code> | <code>/filter &lt;word&gt;</code> | <code>/strict on</code> | <code>/ai on</code>",
  "",
  "<b>مالک ربات · Bot Owner</b>",
  "<code>/setowner</code> | <code>/addcoowner</code> | <code>/delcoowner</code> | <code>/setgroupowner</code> | <code>/groups</code> | <code>/broadcast</code> | <code>/workerkey</code> | <code>/coop on|off</code>",
].join("\n");