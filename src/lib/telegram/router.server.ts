// Update router: commands, callbacks, moderation, media, captcha, game links.

import {
  addWarn,
  countBotOwners,
  db,
  ensureGroup,
  ensureMember,
  getSettings,
  groupStats,
  isBotOwner,
  listStaff,
  logSecurityEvent,
  removeBotOwner,
  resetWarns,
  resolveRole,
  setBotOwner,
  setMemberRole,
  setMutedUntil,
  updateSettings,
  bumpMessageCount,
} from "./db.server";
import {
  assignableRoles,
  hasPermission,
  normalizeRole,
  outranks,
  ROLE_LABEL_FA,
  ROLES,
  type Permission,
  type Role,
} from "./roles";
import {
  adminsKeyboard,
  APP_URL,
  eqKeyboard,
  gameButton,
  HELP_TEXT,
  ownerKeyboard,
  PLAYER_HELP,
  renderEqPanel,
  renderLightsPanel,
  lightsKeyboard,
  renderThemePanel,
  renderVcPanel,
  themeKeyboard,
  vcKeyboard,
  locksKeyboard,
  modKeyboard,
  MOD_HELP,
  panelKeyboardFor,
  playerKeyboard,
  renderLocksPanel,
  renderMainPanel,
  renderPlayerPanel,
  renderSecurityPanel,
  securityKeyboard,
} from "./panels.server";
import * as player from "./player.server";
import { EQ_PRESETS, findEq, findTheme, LIGHT_SHOWS, THEMES } from "./audio";
import { aiAsk, aiGrok, aiSuggestTracks } from "./ai.server";
import { BOT_USERNAME, COOP_NOTE, parseCommand, shouldHandle } from "./coop";
import { botDef, botHandlesCommand } from "./bots";
import { currentBot, resolvedBotUsername } from "./tg.server";
import { onBotJoined, syncGroupStaff } from "./groupsync.server";
import { searchTrack } from "./search.server";
import { deliverTrack, streamerOnline } from "./deliver.server";
import { addVcWarn, resetVcWarns, topMembers } from "./db.server";
import { inspectMessage, LOCK_TYPES, pruneActivity, recordJoin } from "./security.server";
import {
  answerCallback,
  banUser,
  deleteMessage,
  editMessage,
  escapeHtml,
  keyboard,
  kickUser,
  mention,
  restrictUser,
  sendMessage,
  tryCall,
  unbanUser,
  unrestrictUser,
} from "./tg.server";

type TgUser = { id: number; first_name?: string; username?: string; is_bot?: boolean };
type TgChat = { id: number; type: string; title?: string; username?: string };
type TgMessage = {
  message_id: number;
  from?: TgUser;
  chat: TgChat;
  text?: string;
  caption?: string;
  reply_to_message?: TgMessage;
  forward_origin?: unknown;
  forward_date?: number;
  via_bot?: TgUser;
  entities?: Array<{ type: string }>;
  new_chat_members?: TgUser[];
  audio?: { title?: string; duration?: number; file_id: string };
  voice?: { duration?: number; file_id: string };
  video?: unknown;
  photo?: unknown;
  animation?: unknown;
  document?: unknown;
  sticker?: unknown;
  contact?: unknown;
  location?: unknown;
  poll?: unknown;
};

const displayName = (user?: TgUser) => user?.first_name || user?.username || "کاربر";

function mediaKindOf(message: TgMessage) {
  if (message.photo) return "photo" as const;
  if (message.animation) return "gif" as const;
  if (message.video) return "video" as const;
  if (message.voice) return "voice" as const;
  if (message.sticker) return "sticker" as const;
  if (message.document) return "file" as const;
  if (message.contact) return "contact" as const;
  if (message.location) return "location" as const;
  if (message.poll) return "poll" as const;
  return null;
}

async function issueGameToken(userId: number, chatId: number | null, name: string) {
  const token = crypto.randomUUID().replace(/-/g, "");
  await db()
    .from("game_tokens")
    .insert({
      token,
      chat_id: chatId,
      user_id: userId,
      display_name: name,
      expires_at: new Date(Date.now() + 6 * 3600_000).toISOString(),
    });
  return token;
}

async function deny(chatId: number, messageId: number, role: Role) {
  await sendMessage(
    chatId,
    `⛔ سطح دسترسی شما (<b>${ROLE_LABEL_FA[role]}</b>) برای این دستور کافی نیست.`,
    { reply_to_message_id: messageId, allow_sending_without_reply: true },
  );
}

async function targetFromMessage(message: TgMessage, args: string[]) {
  const replyUser = message.reply_to_message?.from;
  if (replyUser && !replyUser.is_bot) return replyUser;
  const raw = args[0];
  if (raw && /^\d+$/.test(raw)) return { id: Number(raw), first_name: `کاربر ${raw}` } as TgUser;
  return null;
}

// ---------------------------------------------------------------- messages

export async function handleMessage(message: TgMessage, isEdit = false) {
  const chat = message.chat;
  const from = message.from;
  if (!from || from.is_bot) return;

  const isGroup = chat.type === "group" || chat.type === "supergroup";
  const text = message.text ?? message.caption ?? "";

  if (isGroup) await ensureGroup(chat.id, chat.title, chat.username);

  const { role } = await resolveRole(isGroup ? chat.id : from.id, from.id, {
    first_name: from.first_name,
    username: from.username,
  });

  if (message.new_chat_members?.length) {
    await handleNewMembers(message);
    return;
  }

  const settingsForCoop = isGroup ? await getSettings(chat.id) : null;
  const activeBot = currentBot();
  const parsedRaw = parseCommand(text, await resolvedBotUsername(activeBot));
  // Capability gate: each bot only ever sees the commands it owns.
  const parsed = parsedRaw && botHandlesCommand(activeBot, parsedRaw.command) ? parsedRaw : null;
  const isCommand = Boolean(parsedRaw);

  if (isGroup && !isCommand && !hasPermission(role, "mod.warn")) {
    const verdict = await inspectMessage({
      chatId: chat.id,
      userId: from.id,
      text,
      isForward: Boolean(message.forward_origin || message.forward_date),
      entities: (message.entities ?? []).map((e) => e.type),
      mediaKind: mediaKindOf(message),
      viaBot: Boolean(message.via_bot),
      isEdit,
    });
    if (verdict.action !== "none") {
      await applyVerdict(chat.id, from, message.message_id, verdict);
      return;
    }
  }

  if (isGroup && !isCommand) {
    await bumpMessageCount(chat.id, from.id);
    if (Math.random() < 0.02) await pruneActivity();
    return;
  }

  if (parsed) {
    if (!shouldHandle(parsed, settingsForCoop?.coop_mode ?? false, isGroup)) return;
    await handleCommand(message, parsed, role, isGroup);
  }
}

async function applyVerdict(
  chatId: number,
  user: TgUser,
  messageId: number,
  verdict: Awaited<ReturnType<typeof inspectMessage>>,
) {
  const settings = await getSettings(chatId);
  await deleteMessage(chatId, messageId);

  if (verdict.action === "delete") return;

  if (verdict.action === "warn") {
    const warns = await addWarn(chatId, user.id);
    await sendMessage(
      chatId,
      `⚠️ ${mention(user.id, displayName(user))} اخطار گرفت (${warns}/${settings.max_warns})\nدلیل: ${verdict.reasons.join("، ")}`,
    );
    if (warns >= settings.max_warns) {
      await punish(
        chatId,
        user,
        settings.punish_action,
        settings.mute_minutes,
        "رسیدن به سقف اخطار",
      );
      await resetWarns(chatId, user.id);
    }
    return;
  }

  await punish(
    chatId,
    user,
    verdict.action === "ban" ? "ban" : "mute",
    settings.mute_minutes,
    verdict.reasons.join("، "),
  );
}

async function punish(
  chatId: number,
  user: TgUser,
  action: string,
  minutes: number,
  reason: string,
) {
  if (action === "ban") {
    await banUser(chatId, user.id);
    await setMemberRole(chatId, user.id, "RESTRICTED");
    await sendMessage(
      chatId,
      `⛔️ ${mention(user.id, displayName(user))} بن شد.\nدلیل: ${escapeHtml(reason)}`,
    );
    return;
  }
  const until = new Date(Date.now() + minutes * 60000);
  await restrictUser(chatId, user.id, Math.floor(until.getTime() / 1000));
  await setMutedUntil(chatId, user.id, until);
  await sendMessage(
    chatId,
    `🔇 ${mention(user.id, displayName(user))} به مدت ${minutes} دقیقه سکوت شد.\nدلیل: ${escapeHtml(reason)}`,
  );
}

async function handleNewMembers(message: TgMessage) {
  const chatId = message.chat.id;
  const settings = await getSettings(chatId);
  for (const member of message.new_chat_members ?? []) {
    if (member.is_bot) continue;
    await ensureMember(chatId, member.id, {
      first_name: member.first_name,
      username: member.username,
    });
    await recordJoin(chatId, member.id);

    if (settings.captcha_enabled) {
      const a = 1 + Math.floor(Math.random() * 9);
      const b = 1 + Math.floor(Math.random() * 9);
      const answer = a + b;
      const options = new Set<number>([
        answer,
        answer + 1,
        Math.max(2, answer - 2),
        2 + Math.floor(Math.random() * 18),
      ]);
      const buttons = [...options]
        .sort(() => Math.random() - 0.5)
        .map((value) => ({ text: String(value), callback_data: `cap:${member.id}:${value}` }));

      await restrictUser(chatId, member.id, Math.floor((Date.now() + 3600_000) / 1000));
      await db()
        .from("pending_captcha")
        .upsert({ chat_id: chatId, user_id: member.id, answer }, { onConflict: "chat_id,user_id" });
      await sendMessage(
        chatId,
        `🛡 ${mention(member.id, displayName(member))} خوش آمدید!\nبرای فعال شدن، حاصل <b>${a} + ${b}</b> را انتخاب کنید.`,
        { reply_markup: keyboard([buttons]) },
      );
    } else if (settings.welcome_text) {
      await sendMessage(chatId, settings.welcome_text.replace("{name}", displayName(member)));
    }
  }
}

// ---------------------------------------------------------------- commands

async function handleCommand(
  message: TgMessage,
  parsed: { command: string; args: string[]; rest: string },
  role: Role,
  isGroup: boolean,
) {
  const chatId = message.chat.id;
  const from = message.from!;
  const { command, args, rest } = parsed;
  const require = (perm: Permission) => hasPermission(role, perm);
  const reply = (body: string, extra: Record<string, unknown> = {}) =>
    sendMessage(chatId, body, { reply_to_message_id: message.message_id, allow_sending_without_reply: true, ...extra });

  switch (command) {
    case "setup":
    case "vcguide": {
      await reply(VC_GUIDE);
      return;
    }
    case "sync": {
      if (!isGroup || !require("mod.warn")) return;
      const r = await syncGroupStaff(chatId);
      await reply(`🔄 مالک و ${r.admins} ادمین دوباره شناسایی شدند.`);
      return;
    }
    case "link": {
      if (!isGroup || !require("mod.warn")) return;
      const res = (await tryCall("createChatInviteLink", {
        chat_id: chatId,
        member_limit: 1,
        expire_date: Math.floor(Date.now() / 1000) + 86400,
        name: `once-${from.id}`,
      })) as { invite_link?: string; result?: { invite_link?: string } } | null;
      const link = res?.invite_link ?? res?.result?.invite_link;
      await reply(link ? `🔗 لینک یک‌بارمصرف (۲۴ ساعت):\n${link}` : "❌ ربات دسترسی ساخت لینک دعوت ندارد.");
      return;
    }
    case "tag": {
      if (!isGroup || !require("mod.warn")) return;
      const q = rest.trim().replace(/^@/, "");
      if (!q) {
        await reply("استفاده: <code>/tag 123456</code> یا <code>/tag @user</code> یا <code>/tag اسم</code>");
        return;
      }
      let qb = db().from("group_members").select("user_id, first_name, username").eq("chat_id", chatId);
      qb = /^\d+$/.test(q) ? qb.eq("user_id", Number(q)) : qb.or(`username.ilike.${q},first_name.ilike.%${q.replace(/[,()%]/g, "")}%`);
      const { data } = await qb.limit(10);
      if (!data?.length) {
        if (/^\d+$/.test(q)) await reply(mention(Number(q), q));
        else await reply("کاربری پیدا نشد.");
        return;
      }
      await reply(data.map((m: { user_id: number; first_name: string | null; username: string | null }) => mention(m.user_id, escapeHtml(m.first_name || m.username || String(m.user_id)))).join(" "));
      return;
    }
    case "tagall": {
      if (!isGroup || !require("mod.warn")) return;
      const { data } = await db().from("group_members").select("user_id, first_name").eq("chat_id", chatId).order("messages_count", { ascending: false }).limit(100);
      const tags = (data ?? []).map((m: { user_id: number; first_name: string | null }) => mention(m.user_id, escapeHtml(m.first_name || "•")));
      for (let i = 0; i < tags.length; i += 5) await sendMessage(chatId, `📢 ${escapeHtml(rest)}\n${tags.slice(i, i + 5).join(" ")}`);
      return;
    }
    case "start": {
      if (isGroup) {
        await reply("🤖 ربات نگهبان فعال است. برای دیدن پنل خود <code>/panel</code> بفرستید.");
      } else {
        const token = await issueGameToken(from.id, null, displayName(from));
        await reply(
          "🤖 <b>ربات نگهبان + مدیا پلیر</b>\nمن را به گروه اضافه کنید و ادمین کنید.\n\n" +
            HELP_TEXT,
          { reply_markup: keyboard([
            [gameButton(token, true)],
            ...(String(from.id) === "5903032289"
              ? [[{ text: "👑 ورود مالک به پنل پدی موزیک", web_app: { url: `${APP_URL}/login` } }]]
              : []),
          ]) },
        );
      }
      return;
    }

    case "help":
    case "mhelp":
      await reply(HELP_TEXT);
      return;

    case "coop": {
      if (args[0] === "on" || args[0] === "off") {
        if (!require("settings")) return deny(chatId, message.message_id, role);
        await updateSettings(chatId, { coop_mode: args[0] === "on" });
      }
      const s2 = await getSettings(chatId);
      await reply(`${COOP_NOTE}\n\nوضعیت فعلی: <b>${s2.coop_mode ? "روشن" : "خاموش"}</b>`);
      return;
    }

    case "panel":
    case "mpanel": {
      const body = await renderMainPanel(isGroup ? chatId : from.id, role, displayName(from));
      await reply(body, { reply_markup: keyboard(panelKeyboardFor(role)) });
      return;
    }

    case "me": {
      const member = await ensureMember(isGroup ? chatId : from.id, from.id, {
        first_name: from.first_name,
        username: from.username,
      });
      await reply(
        [
          `👤 ${mention(from.id, displayName(from))}`,
          `سطح دسترسی: <b>${ROLE_LABEL_FA[role]}</b>`,
          `اخطارها: ${member.warns}`,
          `پیام‌ها: ${member.messages_count} | اعتبار: ${member.reputation}`,
        ].join("\n"),
      );
      return;
    }

    case "rules": {
      const settings = await getSettings(chatId);
      await reply(
        settings.rules_text ? escapeHtml(settings.rules_text) : "📜 هنوز قوانینی ثبت نشده است.",
      );
      return;
    }

    case "setrules": {
      if (!require("settings")) return deny(chatId, message.message_id, role);
      await updateSettings(chatId, { rules_text: rest });
      await reply("✅ قوانین ثبت شد.");
      return;
    }

    case "setwelcome": {
      if (!require("settings")) return deny(chatId, message.message_id, role);
      await updateSettings(chatId, { welcome_text: rest });
      await reply("✅ پیام خوش‌آمد ثبت شد. از {name} برای نام کاربر استفاده کنید.");
      return;
    }

    // ---------------- game (available to everyone, including plain members)
    case "game": {
      const settings = isGroup ? await getSettings(chatId) : null;
      if (settings && !settings.game_enabled) {
        await reply("🎮 بازی در این گروه غیرفعال است.");
        return;
      }
      const token = await issueGameToken(from.id, isGroup ? chatId : null, displayName(from));
      await reply("🛩 <b>هواپیمای آتاری</b> — امتیازت ثبت و در جدول گروه نمایش داده می‌شود.", {
        reply_markup: keyboard([[gameButton(token, !isGroup)]]),
      });
      return;
    }

    case "top": {
      const { data } = await db()
        .from("game_scores")
        .select("display_name, score, wave")
        .eq("chat_id", chatId)
        .order("score", { ascending: false })
        .limit(10);
      const rows = (data ?? []) as Array<{ display_name: string; score: number; wave: number }>;
      if (!rows.length) {
        await reply("🏆 هنوز امتیازی ثبت نشده. با <code>/game</code> شروع کنید.");
        return;
      }
      const medals = ["🥇", "🥈", "🥉"];
      await reply(
        ["<b>🏆 جدول امتیازهای هواپیمای آتاری</b>", ""]
          .concat(
            rows.map(
              (r, i) =>
                `${medals[i] ?? `${i + 1}.`} ${escapeHtml(r.display_name ?? "کاربر")} — <b>${r.score}</b> (موج ${r.wave})`,
            ),
          )
          .join("\n"),
      );
      return;
    }

    // ---------------- media player
    case "play": {
      if (!require("media.request")) return deny(chatId, message.message_id, role);
      const attachment = message.reply_to_message?.audio ?? message.audio;
      if (!rest && !attachment) {
        await reply(
          "❌ استفاده: <code>/play نام آهنگ یا لینک</code>\n<i>Usage: /play &lt;song name or link&gt;</i>",
        );
        return;
      }

      let resolved: {
        title?: string | undefined;
        file_id?: string | undefined;
        duration?: number | undefined;
        media_type?: string | undefined;
      } | undefined;
      let note: string | undefined;

      if (attachment) {
        resolved = {
          title: attachment.title ?? rest ?? "فایل صوتی",
          file_id: attachment.file_id,
          duration: attachment.duration,
          media_type: "audio",
        };
      } else {
        const found = await searchTrack(rest);
        if (found) {
          resolved = {
            title: found.title,
            file_id: found.url,
            duration: found.duration ?? undefined,
            media_type: "audio",
          };
          if (found.preview) note = "پیش‌نمایش ۳۰ ثانیه‌ای · 30s preview (iTunes)";
        }
      }

      const { track, startedNow } = await player.enqueue(
        chatId,
        rest,
        { id: from.id, name: displayName(from) },
        resolved,
      );

      await reply(
        startedNow
          ? `▶️ در حال پخش · Now playing: <b>${escapeHtml(track.title)}</b>`
          : `➕ به صف اضافه شد · Added to queue: <b>${escapeHtml(track.title)}</b>`,
        { reply_markup: keyboard(playerKeyboard(hasPermission(role, "media.control"), chatId)) },
      );

      if (startedNow) {
        const state = await player.getState(chatId);
        if (!streamerOnline(state)) await deliverTrack(chatId, track, note);
      }
      return;
    }

    case "np":
    case "mplayer":
    case "player":
    case "music": {
      const body = await renderPlayerPanel(chatId);
      await reply(body, {
        reply_markup: keyboard(playerKeyboard(hasPermission(role, "media.control"), chatId)),
      });
      return;
    }

    case "queue": {
      await reply(await renderPlayerPanel(chatId));
      return;
    }

    case "pause":
    case "resume":
    case "skip":
    case "stop":
    case "shuffle":
    case "repeat":
    case "clear": {
      if (!require("media.control")) return deny(chatId, message.message_id, role);
      if (command === "pause") await player.pause(chatId);
      if (command === "resume") await player.resume(chatId);
      if (command === "stop") await player.stop(chatId);
      if (command === "clear") await player.clearQueue(chatId);
      if (command === "shuffle") await player.toggleShuffle(chatId);
      if (command === "repeat") await player.cycleRepeat(chatId);
      let nextTrack: Awaited<ReturnType<typeof player.skip>> = null;
      if (command === "skip") nextTrack = await player.skip(chatId);
      await reply(await renderPlayerPanel(chatId), {
        reply_markup: keyboard(playerKeyboard(true, chatId)),
      });
      if (nextTrack) {
        const st = await player.getState(chatId);
        if (!streamerOnline(st)) await deliverTrack(chatId, nextTrack);
      }
      return;
    }

    case "volume": {
      if (!require("media.control")) return deny(chatId, message.message_id, role);
      const value = Number(args[0]);
      if (!Number.isFinite(value)) {
        const state = await player.getState(chatId);
        await reply(`🔊 صدای فعلی: <b>${state.volume}%</b>`);
        return;
      }
      const state = await player.setVolume(chatId, value);
      await reply(`🔊 صدا روی <b>${state.volume}%</b> تنظیم شد.`);
      return;
    }

    case "playnext": {
      if (!require("media.request")) return deny(chatId, message.message_id, role);
      if (!rest) {
        await reply("❌ استفاده: <code>/playnext نام آهنگ</code>");
        return;
      }
      const { track } = await player.enqueue(chatId, rest, {
        id: from.id,
        name: displayName(from),
      });
      await player.playNext(chatId, track.id);
      await reply(`⏭ بعد از آهنگ فعلی پخش می‌شود: <b>${escapeHtml(track.title)}</b>`);
      return;
    }

    case "eq": {
      if (!require("media.control")) return deny(chatId, message.message_id, role);
      const id = (args[0] ?? "").toLowerCase();
      if (id && EQ_PRESETS.some((p) => p.id === id)) {
        await player.setEq(chatId, id);
      }
      await reply(await renderEqPanel(chatId), {
        reply_markup: keyboard(await eqKeyboard(chatId)),
      });
      return;
    }

    case "lights": {
      if (!require("media.control")) return deny(chatId, message.message_id, role);
      const id = (args[0] ?? "").toLowerCase();
      if (id && LIGHT_SHOWS.some((l) => l.id === id)) await player.setLights(chatId, id);
      await reply(await renderLightsPanel(chatId), {
        reply_markup: keyboard(await lightsKeyboard(chatId)),
      });
      return;
    }

    case "theme": {
      if (!require("media.control")) return deny(chatId, message.message_id, role);
      const id = (args[0] ?? "").toLowerCase();
      if (id && THEMES.some((t) => t.id === id)) await player.setTheme(chatId, id);
      await reply(await renderThemePanel(chatId), {
        reply_markup: keyboard(await themeKeyboard(chatId)),
      });
      return;
    }

    case "bass": {
      if (!require("media.control")) return deny(chatId, message.message_id, role);
      const value = Number(args[0]);
      if (Number.isFinite(value))
        await player.patchState(chatId, { bass: Math.max(-6, Math.min(12, value)) });
      const st = await player.getState(chatId);
      await reply(`🎛 تقویت بیس: <b>${st.bass > 0 ? "+" : ""}${st.bass} dB</b>`);
      return;
    }

    case "speed": {
      if (!require("media.control")) return deny(chatId, message.message_id, role);
      const value = Number(args[0]);
      if (Number.isFinite(value)) await player.setSpeed(chatId, value);
      const st = await player.getState(chatId);
      await reply(`⏩ سرعت پخش: <b>${Number(st.speed).toFixed(2)}x</b>`);
      return;
    }

    case "seek": {
      if (!require("media.control")) return deny(chatId, message.message_id, role);
      const value = Number(args[0]);
      if (!Number.isFinite(value)) {
        await reply("❌ استفاده: <code>/seek 30</code> یا <code>/seek -15</code>");
        return;
      }
      await player.seek(chatId, value);
      await reply(await renderPlayerPanel(chatId), {
        reply_markup: keyboard(playerKeyboard(true, chatId)),
      });
      return;
    }

    case "jump": {
      if (!require("media.control")) return deny(chatId, message.message_id, role);
      const track = await player.jumpTo(chatId, Number(args[0]));
      await reply(
        track ? `▶️ پرش به: <b>${escapeHtml(track.title)}</b>` : "❌ چنین آهنگی در صف نیست.",
      );
      return;
    }

    case "remove": {
      if (!require("media.control")) return deny(chatId, message.message_id, role);
      const removed = await player.removeAt(chatId, Number(args[0]));
      await reply(
        removed ? `🗑 حذف شد: <b>${escapeHtml(removed.title)}</b>` : "❌ چنین آهنگی در صف نیست.",
      );
      return;
    }

    case "djonly": {
      if (!require("settings")) return deny(chatId, message.message_id, role);
      await updateSettings(chatId, { dj_only: args[0] !== "off" });
      await reply(
        args[0] !== "off"
          ? "🎧 فقط ادمین‌ها می‌توانند آهنگ بدهند."
          : "🎧 درخواست آهنگ برای همه باز شد.",
      );
      return;
    }

    case "vc": {
      if (!require("media.vc")) return deny(chatId, message.message_id, role);
      const sub = (args[0] ?? "").toLowerCase();
      if (sub === "join" || sub === "leave") {
        await player.queueVcAction(chatId, sub);
        await reply(
          sub === "join"
            ? "📞 درخواست ورود به ویس‌چت ارسال شد."
            : "📴 درخواست خروج از ویس‌چت ارسال شد.",
        );
        return;
      }
      await reply(await renderVcPanel(chatId), {
        reply_markup: keyboard(await vcKeyboard(chatId)),
      });
      return;
    }

    case "vmuteall":
    case "vunmuteall": {
      if (!require("media.vc")) return deny(chatId, message.message_id, role);
      const mute = command === "vmuteall";
      await player.queueVcAction(chatId, mute ? "mute_all" : "unmute_all");
      await player.patchState(chatId, { vc_muted: mute });
      await reply(mute ? "🔇 همهٔ کاربران ویس‌چت بی‌صدا شدند." : "🔊 ویس‌چت باز شد.");
      return;
    }

    case "vmute":
    case "vunmute":
    case "vwarns": {
      if (!require("media.vc")) return deny(chatId, message.message_id, role);
      const target = await targetFromMessage(message, args);
      if (!target) {
        await reply("❌ روی پیام کاربر ریپلای کنید.");
        return;
      }
      const targetMember = await ensureMember(chatId, target.id, {
        first_name: target.first_name,
        username: target.username,
      });
      if (command === "vwarns") {
        await reply(
          `🎙 اخطارهای ویس‌چت ${mention(target.id, displayName(target))}: <b>${targetMember.vc_warns ?? 0}/3</b>`,
        );
        return;
      }
      if (command === "vunmute") {
        await player.queueVcAction(chatId, "unmute_user", target.id);
        await resetVcWarns(chatId, target.id);
        await unrestrictUser(chatId, target.id);
        await reply(
          `🔊 ${mention(target.id, displayName(target))} در ویس‌چت آزاد شد و اخطارهایش پاک شد.`,
        );
        return;
      }
      if (!outranks(role, targetMember.role)) {
        await reply("⛔ این کاربر هم‌سطح یا بالاتر از شماست.");
        return;
      }
      const warns = await addVcWarn(chatId, target.id);
      if (warns === 1) {
        await reply(`⚠️ اخطار اول ویس‌چت برای ${mention(target.id, displayName(target))} (۱/۳)`);
      } else if (warns === 2) {
        await player.queueVcAction(chatId, "mute_user", target.id);
        await reply(
          `🔇 اخطار دوم — ${mention(target.id, displayName(target))} در ویس‌چت بی‌صدا شد (۲/۳)`,
        );
      } else {
        await player.queueVcAction(chatId, "mute_user", target.id);
        const settings2 = await getSettings(chatId);
        await punish(chatId, target, "mute", settings2.mute_minutes, "سه اخطار در ویس‌چت");
        await resetVcWarns(chatId, target.id);
      }
      await logSecurityEvent(chatId, target.id, "vc_warn", 0.4, `اخطار ویس‌چت ${warns}`, "vmute");
      return;
    }

    case "ask": {
      if (!rest) {
        await reply("❌ استفاده: <code>/ask سوالت</code>");
        return;
      }
      const answer = await aiAsk(rest);
      await reply(
        answer
          ? escapeHtml(answer)
              .replace(/&lt;b&gt;/g, "<b>")
              .replace(/&lt;\/b&gt;/g, "</b>")
          : "❌ دستیار در دسترس نیست.",
      );
      return;
    }

    case "grok": {
      if (!rest) {
        await reply("❌ استفاده: <code>/grok سوالت</code>\n<i>Usage: /grok your question</i>");
        return;
      }
      const answer = await aiGrok(rest);
      await reply(
        answer
          ? `🐺 <b>گرگ · Grok</b>\n${escapeHtml(answer)
              .replace(/&lt;b&gt;/g, "<b>")
              .replace(/&lt;\/b&gt;/g, "</b>")}`
          : "❌ هوش مصنوعی در دسترس نیست. / AI unavailable.",
      );
      return;
    }

    case "commands": {
      await reply(
        [
          `<b>📋 دستورات شما · Your commands</b>  —  ${ROLE_LABEL_FA[role]}`,
          "",
          "<b>همه · Everyone</b>",
          "<code>/panel /help /me /game /top /ask /grok /np /queue</code>",
          ...(require("media.request")
            ? ["", "<b>درخواست آهنگ · Requests</b>", "<code>/play /suggest</code>"]
            : []),
          ...(require("media.control")
            ? [
                "",
                "<b>کنترل پلیر · Player control</b>",
                "<code>/pause /resume /skip /stop /clear /shuffle /repeat /volume /seek /jump /remove /playnext</code>",
                "<code>/eq /theme /lights /bass /speed /vc /djonly</code>",
              ]
            : []),
          ...(require("mod.warn")
            ? ["", "<b>مدیریت · Moderation</b>", "<code>!warn !mute !unmute !kick !ban !unban !purge /vmute /vwarns</code>"]
            : []),
          ...(require("security")
            ? ["", "<b>امنیت · Security</b>", "<code>/security /lock /unlock /filter /strict /ai</code>"]
            : []),
          ...(require("manage_admins") ? ["", "<b>ادمین‌ها · Admins</b>", "<code>/setrole /admins</code>"] : []),
          ...(require("all")
            ? ["", "<b>مالک ربات · Bot owner</b>", "<code>/setowner /addcoowner /groups /broadcast /workerkey /coop</code>"]
            : []),
        ].join("\n"),
      );
      return;
    }

    case "suggest": {
      if (!require("media.request")) return deny(chatId, message.message_id, role);
      const current = await player.getCurrent(chatId);
      const seed = rest || current?.title;
      if (!seed) {
        await reply("❌ اول یک آهنگ پخش کنید یا نام بدهید.");
        return;
      }
      const list = await aiSuggestTracks(seed, 4);
      await reply(
        list.length
          ? ["<b>🎯 پیشنهاد هوشمند</b>", ""]
              .concat(list.map((t, i) => `${i + 1}. ${escapeHtml(t)}`))
              .join("\n")
          : "❌ پیشنهادی پیدا نشد.",
      );
      return;
    }

    case "strict":
    case "ai": {
      if (!require("security")) return deny(chatId, message.message_id, role);
      const on = args[0] !== "off";
      await updateSettings(chatId, command === "strict" ? { strict_mode: on } : { ai_enabled: on });
      await reply(
        `${command === "strict" ? "🚨 حالت سخت‌گیرانه" : "🤖 تشخیص هوشمند"} ${on ? "روشن" : "خاموش"} شد.`,
      );
      return;
    }

    case "groups": {
      if (!require("all")) return deny(chatId, message.message_id, role);
      const { data } = await db().from("tg_groups").select("chat_id, title").limit(30);
      const rows = (data ?? []) as Array<{ chat_id: number; title: string | null }>;
      await reply(
        rows.length
          ? ["<b>🌐 گروه‌های ربات</b>", ""]
              .concat(rows.map((g) => `• ${escapeHtml(g.title ?? String(g.chat_id))}`))
              .join("\n")
          : "هنوز در گروهی نیستم.",
      );
      return;
    }

    case "broadcast": {
      if (!require("all")) return deny(chatId, message.message_id, role);
      if (!rest) {
        await reply("❌ استفاده: <code>/broadcast متن پیام</code>");
        return;
      }
      const { data } = await db()
        .from("tg_groups")
        .select("chat_id")
        .eq("is_active", true)
        .limit(200);
      const rows = (data ?? []) as Array<{ chat_id: number }>;
      for (const g of rows)
        await sendMessage(g.chat_id, `📢 <b>پیام مالک ربات</b>\n\n${escapeHtml(rest)}`);
      await reply(`✅ برای ${rows.length} گروه ارسال شد.`);
      return;
    }

    // ---------------- moderation
    case "warn":
    case "unwarn":
    case "mute":
    case "unmute":
    case "kick":
    case "ban":
    case "unban":
    case "info": {
      await handleModeration(command, message, args, role, reply);
      return;
    }

    case "purge": {
      if (!require("mod.purge")) return deny(chatId, message.message_id, role);
      const start = message.reply_to_message?.message_id;
      if (!start) {
        await reply("❌ روی اولین پیامی که می‌خواهید پاک شود ریپلای کنید.");
        return;
      }
      let removed = 0;
      for (let id = start; id <= message.message_id; id += 1) {
        // eslint-disable-next-line no-await-in-loop
        const ok = await deleteMessage(chatId, id);
        if (ok) removed += 1;
        if (id - start > 100) break;
      }
      await sendMessage(chatId, `🧹 ${removed} پیام پاک شد.`);
      return;
    }

    case "setrole": {
      if (!require("manage_admins")) return deny(chatId, message.message_id, role);
      const target = await targetFromMessage(message, args.slice(1));
      const requested = normalizeRole(args[0]);
      if (!target) {
        await reply("❌ روی پیام کاربر ریپلای کنید: <code>/setrole ADMIN</code>");
        return;
      }
      if (!args[0] || !ROLES.includes(requested)) {
        await reply(`❌ نقش نامعتبر. نقش‌های مجاز شما: ${assignableRoles(role).join("، ")}`);
        return;
      }
      if (!assignableRoles(role).includes(requested)) {
        await reply("⛔ نمی‌توانید نقشی هم‌سطح یا بالاتر از خودتان بدهید.");
        return;
      }
      const targetMember = await ensureMember(chatId, target.id, {
        first_name: target.first_name,
        username: target.username,
      });
      if (!outranks(role, targetMember.role)) {
        await reply("⛔ این کاربر هم‌سطح یا بالاتر از شماست.");
        return;
      }
      await setMemberRole(chatId, target.id, requested, {
        first_name: target.first_name,
        username: target.username,
      });
      await reply(
        `✅ ${mention(target.id, displayName(target))} اکنون <b>${ROLE_LABEL_FA[requested]}</b> است.`,
      );
      return;
    }

    case "staff": {
      const staff = await listStaff(chatId);
      if (!staff.length) {
        await reply("هنوز ادمینی ثبت نشده است.");
        return;
      }
      await reply(
        ["<b>👥 کادر مدیریت</b>", ""]
          .concat(
            staff.map(
              (s) =>
                `• ${escapeHtml(s.first_name ?? String(s.user_id))} — ${ROLE_LABEL_FA[normalizeRole(s.role)]}`,
            ),
          )
          .join("\n"),
      );
      return;
    }

    // ---------------- security
    case "security": {
      if (!require("security")) return deny(chatId, message.message_id, role);
      await reply(await renderSecurityPanel(chatId), {
        reply_markup: keyboard(await securityKeyboard(chatId)),
      });
      return;
    }

    case "lock":
    case "unlock": {
      if (!require("locks")) return deny(chatId, message.message_id, role);
      const type = (args[0] ?? "").toLowerCase();
      if (!LOCK_TYPES.includes(type as never)) {
        await reply(`❌ نوع قفل نامعتبر.\nمجاز: ${LOCK_TYPES.join("، ")}`);
        return;
      }
      const settings = await getSettings(chatId);
      const locks = { ...(settings.locks ?? {}), [type]: command === "lock" };
      await updateSettings(chatId, { locks });
      await reply(
        `${command === "lock" ? "🔒" : "🔓"} قفل <b>${type}</b> ${command === "lock" ? "فعال" : "غیرفعال"} شد.`,
      );
      return;
    }

    case "filter":
    case "unfilter": {
      if (!require("security")) return deny(chatId, message.message_id, role);
      const word = rest.trim().toLowerCase();
      if (word.length < 2) {
        await reply("❌ کلمه باید حداقل ۲ حرف باشد.");
        return;
      }
      const settings = await getSettings(chatId);
      const words = new Set(settings.banned_words);
      if (command === "filter") words.add(word);
      else words.delete(word);
      await updateSettings(chatId, { banned_words: [...words] });
      await reply(`✅ لیست کلمات ممنوعه بروزرسانی شد (${words.size} مورد).`);
      return;
    }

    case "stats": {
      if (!require("stats")) return deny(chatId, message.message_id, role);
      const stats = await groupStats(chatId);
      await reply(
        [
          "<b>📊 آمار گروه</b>",
          `اعضای ثبت‌شده: ${stats.members}`,
          `رویداد امنیتی ۲۴ ساعت اخیر: ${stats.events24h}`,
          `آهنگ در صف: ${stats.queued}`,
        ].join("\n"),
      );
      return;
    }

    // ---------------- owner
    case "setowner": {
      const owners = await countBotOwners();
      if (owners === 0) {
        await setBotOwner(from.id, "BOT_OWNER", from.username);
        await reply("👑 شما به عنوان مالک ربات ثبت شدید.");
        return;
      }
      if (!require("all")) return deny(chatId, message.message_id, role);
      const target = await targetFromMessage(message, args);
      if (!target) {
        await reply("❌ روی پیام کاربر ریپلای کنید.");
        return;
      }
      await setBotOwner(target.id, "BOT_OWNER", target.username);
      await reply("👑 مالک جدید ثبت شد.");
      return;
    }

    case "addcoowner":
    case "delcoowner": {
      if (!require("all")) return deny(chatId, message.message_id, role);
      const target = await targetFromMessage(message, args);
      if (!target) {
        await reply("❌ روی پیام کاربر ریپلای کنید.");
        return;
      }
      if (command === "addcoowner") await setBotOwner(target.id, "CO_OWNER", target.username);
      else await removeBotOwner(target.id);
      await reply("✅ انجام شد.");
      return;
    }

    case "setgroupowner": {
      if (!require("all")) return deny(chatId, message.message_id, role);
      const target = await targetFromMessage(message, args);
      if (!target) {
        await reply("❌ روی پیام کاربر ریپلای کنید.");
        return;
      }
      await setMemberRole(chatId, target.id, "GROUP_OWNER", {
        first_name: target.first_name,
        username: target.username,
      });
      await reply(`🏛 ${mention(target.id, displayName(target))} مدیر گروه شد.`);
      return;
    }

    case "workerkey": {
      if (!require("all")) return deny(chatId, message.message_id, role);
      if (isGroup) {
        await reply("🔐 این دستور فقط در چت خصوصی با ربات کار می‌کند.");
        return;
      }
      const { workerKey } = await import("./worker-auth.server");
      await reply(
        [
          "<b>🔐 کلید استریمر ویس‌چت</b>",
          "این کلید را در فایل env سرور pytgcalls بگذارید:",
          `<code>PLAYER_WORKER_KEY=${await workerKey()}</code>`,
          `<code>PLAYER_API=${APP_URL}/api/public/player/worker</code>`,
        ].join("\n"),
      );
      return;
    }

    default:
      return;
  }
}

async function handleModeration(
  command: string,
  message: TgMessage,
  args: string[],
  role: Role,
  reply: (body: string, extra?: Record<string, unknown>) => Promise<unknown>,
) {
  const chatId = message.chat.id;
  const permissionByCommand: Record<string, Permission> = {
    warn: "mod.warn",
    unwarn: "mod.warn",
    mute: "mod.mute",
    unmute: "mod.mute",
    kick: "mod.kick",
    ban: "mod.ban",
    unban: "mod.ban",
    info: "mod.warn",
  };
  const perm = permissionByCommand[command]!;
  if (!hasPermission(role, perm)) return deny(chatId, message.message_id, role);

  const target = await targetFromMessage(message, args);
  if (!target) {
    await reply("❌ روی پیام کاربر موردنظر ریپلای کنید.");
    return;
  }

  const targetMember = await ensureMember(chatId, target.id, {
    first_name: target.first_name,
    username: target.username,
  });
  const targetOwner = await isBotOwner(target.id);
  const effectiveTargetRole = targetOwner ?? targetMember.role;

  if (command !== "info" && !outranks(role, effectiveTargetRole)) {
    await reply("⛔ این کاربر هم‌سطح یا بالاتر از شماست.");
    return;
  }

  const settings = await getSettings(chatId);

  switch (command) {
    case "info":
      await reply(
        [
          `👤 ${mention(target.id, displayName(target))}`,
          `آیدی: <code>${target.id}</code>`,
          `نقش: <b>${ROLE_LABEL_FA[normalizeRole(effectiveTargetRole)]}</b>`,
          `اخطار: ${targetMember.warns}/${settings.max_warns}`,
          `پیام‌ها: ${targetMember.messages_count} | اعتبار: ${targetMember.reputation}`,
          targetMember.muted_until
            ? `سکوت تا: ${new Date(targetMember.muted_until).toLocaleString("fa-IR")}`
            : "",
        ]
          .filter(Boolean)
          .join("\n"),
      );
      return;
    case "warn": {
      const warns = await addWarn(chatId, target.id);
      await logSecurityEvent(chatId, target.id, "manual_warn", 0.4, args.join(" "), "warn");
      await reply(`⚠️ اخطار ثبت شد (${warns}/${settings.max_warns}).`);
      if (warns >= settings.max_warns) {
        await punish(chatId, target, settings.punish_action, settings.mute_minutes, "سقف اخطار");
        await resetWarns(chatId, target.id);
      }
      return;
    }
    case "unwarn":
      await resetWarns(chatId, target.id);
      await reply("✅ اخطارها پاک شد.");
      return;
    case "mute": {
      const minutes = Number(args.find((a) => /^\d+$/.test(a))) || settings.mute_minutes;
      await punish(chatId, target, "mute", minutes, "دستور مدیر");
      return;
    }
    case "unmute":
      await unrestrictUser(chatId, target.id);
      await setMutedUntil(chatId, target.id, null);
      await reply("🔊 سکوت برداشته شد.");
      return;
    case "kick":
      await kickUser(chatId, target.id);
      await reply(`👢 ${mention(target.id, displayName(target))} اخراج شد.`);
      return;
    case "ban":
      await punish(chatId, target, "ban", 0, "دستور مدیر");
      return;
    case "unban":
      await unbanUser(chatId, target.id);
      await setMemberRole(chatId, target.id, "MEMBER");
      await reply("✅ کاربر آنبن شد.");
      return;
    default:
      return;
  }
}

// ---------------------------------------------------------------- callbacks

export async function handleCallback(query: {
  id: string;
  data?: string;
  from: TgUser;
  message?: TgMessage;
}) {
  const data = query.data ?? "";
  const message = query.message;
  if (!message) return;
  const chatId = message.chat.id;
  const isGroup = message.chat.type === "group" || message.chat.type === "supergroup";
  const { role } = await resolveRole(isGroup ? chatId : query.from.id, query.from.id, {
    first_name: query.from.first_name,
    username: query.from.username,
  });

  const refuse = () => answerCallback(query.id, "⛔ دسترسی ندارید.", true);

  // captcha is handled before permission checks
  if (data.startsWith("cap:")) {
    const [, rawUser, rawValue] = data.split(":");
    const userId = Number(rawUser);
    if (query.from.id !== userId) return answerCallback(query.id, "این دکمه برای شما نیست.", true);
    const { data: pending } = await db()
      .from("pending_captcha")
      .select("answer")
      .eq("chat_id", chatId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!pending) return answerCallback(query.id, "منقضی شده.", true);
    if (Number(rawValue) !== pending.answer) {
      await answerCallback(query.id, "❌ پاسخ اشتباه است.", true);
      return;
    }
    await unrestrictUser(chatId, userId);
    await db().from("pending_captcha").delete().eq("chat_id", chatId).eq("user_id", userId);
    await db()
      .from("group_members")
      .update({ is_verified: true })
      .eq("chat_id", chatId)
      .eq("user_id", userId);
    await answerCallback(query.id, "✅ تایید شدید.");
    const settings = await getSettings(chatId);
    await editMessage(
      chatId,
      message.message_id,
      settings.welcome_text
        ? settings.welcome_text.replace("{name}", displayName(query.from))
        : `✅ ${mention(userId, displayName(query.from))} تایید شد. خوش آمدید!`,
    );
    return;
  }

  if (data === "panel:main") {
    await editMessage(
      chatId,
      message.message_id,
      await renderMainPanel(chatId, role, displayName(query.from)),
      {
        reply_markup: keyboard(panelKeyboardFor(role)),
      },
    );
    return answerCallback(query.id);
  }

  if (data === "panel:game") {
    const token = await issueGameToken(
      query.from.id,
      isGroup ? chatId : null,
      displayName(query.from),
    );
    await answerCallback(query.id, "لینک بازی ارسال شد.");
    await sendMessage(chatId, `🛩 ${mention(query.from.id, displayName(query.from))} بزن بریم!`, {
      reply_markup: keyboard([[gameButton(token, !isGroup)]]),
    });
    return;
  }

  if (data === "panel:player" || data.startsWith("mus:")) {
    const action = data.startsWith("mus:") ? data.slice(4) : "refresh";
    const canControl = hasPermission(role, "media.control");
    if (action !== "refresh" && !canControl) return refuse();

    let advanced: Awaited<ReturnType<typeof player.skip>> = null;
    if (action === "pause") await player.pause(chatId);
    if (action === "resume") await player.resume(chatId);
    if (action === "skip") advanced = await player.skip(chatId);
    if (action === "stop") await player.stop(chatId);
    if (action === "clear") await player.clearQueue(chatId);
    if (action === "repeat") await player.cycleRepeat(chatId);
    if (action === "shuffle") await player.toggleShuffle(chatId);
    if (action === "volup" || action === "voldown") {
      const state = await player.getState(chatId);
      await player.setVolume(chatId, state.volume + (action === "volup" ? 10 : -10));
    }
    await editMessage(chatId, message.message_id, await renderPlayerPanel(chatId), {
      reply_markup: keyboard(playerKeyboard(canControl, chatId)),
    });
    if (advanced) {
      const st = await player.getState(chatId);
      if (!streamerOnline(st)) await deliverTrack(chatId, advanced);
    }
    return answerCallback(query.id);
  }

  if (data === "panel:help") {
    await editMessage(chatId, message.message_id, HELP_TEXT, {
      reply_markup: keyboard([[{ text: "⬅️ بازگشت", callback_data: "panel:main" }]]),
    });
    return answerCallback(query.id);
  }

  if (data === "panel:coop") {
    await editMessage(chatId, message.message_id, COOP_NOTE, {
      reply_markup: keyboard([[{ text: "⬅️ بازگشت", callback_data: "panel:main" }]]),
    });
    return answerCallback(query.id);
  }

  if (data === "panel:eq" || data.startsWith("eq:")) {
    if (data !== "panel:eq" && !hasPermission(role, "media.control")) return refuse();
    if (data.startsWith("eq:set:")) await player.setEq(chatId, data.split(":")[2]!);
    if (data.startsWith("eq:bass:")) await player.setBass(chatId, Number(data.split(":")[2]));
    if (data.startsWith("eq:speed:")) {
      const st = await player.getState(chatId);
      await player.setSpeed(chatId, Number(st.speed) + Number(data.split(":")[2]));
    }
    await editMessage(chatId, message.message_id, await renderEqPanel(chatId), {
      reply_markup: keyboard(await eqKeyboard(chatId)),
    });
    return answerCallback(query.id);
  }

  if (data === "panel:lights" || data.startsWith("lights:set:")) {
    if (!hasPermission(role, "media.control")) return refuse();
    if (data.startsWith("lights:set:")) await player.setLights(chatId, data.split(":")[2]!);
    await editMessage(chatId, message.message_id, await renderLightsPanel(chatId), {
      reply_markup: keyboard(await lightsKeyboard(chatId)),
    });
    return answerCallback(query.id);
  }

  if (data === "panel:theme" || data.startsWith("theme:set:")) {
    if (data.startsWith("theme:set:")) {
      if (!hasPermission(role, "media.control")) return refuse();
      await player.setTheme(chatId, data.split(":")[2]!);
    }
    await editMessage(chatId, message.message_id, await renderThemePanel(chatId), {
      reply_markup: keyboard(await themeKeyboard(chatId)),
    });
    return answerCallback(query.id);
  }

  if (data === "panel:vc" || data.startsWith("vc:")) {
    if (!hasPermission(role, "media.vc")) return refuse();
    if (data === "vc:join" || data === "vc:leave")
      await player.queueVcAction(chatId, data.slice(3) as "join");
    if (data === "vc:mute_all" || data === "vc:unmute_all") {
      const mute = data === "vc:mute_all";
      await player.queueVcAction(chatId, mute ? "mute_all" : "unmute_all");
      await player.patchState(chatId, { vc_muted: mute });
    }
    await editMessage(chatId, message.message_id, await renderVcPanel(chatId), {
      reply_markup: keyboard(await vcKeyboard(chatId)),
    });
    return answerCallback(query.id);
  }

  if (data === "panel:stats") {
    if (!hasPermission(role, "stats")) return refuse();
    const stats = await groupStats(chatId);
    return answerCallback(
      query.id,
      `اعضا: ${stats.members}\nرویداد ۲۴ساعت: ${stats.events24h}\nصف پخش: ${stats.queued}`,
      true,
    );
  }

  if (data === "mod:active") {
    if (!hasPermission(role, "stats")) return refuse();
    const rows = await topMembers(chatId, 10);
    return answerCallback(
      query.id,
      rows.length
        ? rows
            .map((m, i) => `${i + 1}. ${m.first_name ?? m.user_id}: ${m.messages_count}`)
            .join("\n")
        : "داده‌ای نیست.",
      true,
    );
  }

  if (data === "mod:events") {
    if (!hasPermission(role, "stats")) return refuse();
    const { data: rows } = await db()
      .from("security_events")
      .select("kind, action_taken")
      .eq("chat_id", chatId)
      .order("created_at", { ascending: false })
      .limit(8);
    const list = (rows ?? []) as Array<{ kind: string; action_taken: string }>;
    return answerCallback(
      query.id,
      list.length ? list.map((e) => `${e.kind} → ${e.action_taken}`).join("\n") : "رویدادی نیست.",
      true,
    );
  }

  if (data === "panel:mod" || data === "mod:staff") {
    if (!hasPermission(role, "mod.warn")) return refuse();
    if (data === "mod:staff") {
      const staff = await listStaff(chatId);
      return answerCallback(
        query.id,
        staff.length
          ? staff
              .map((s) => `${s.first_name ?? s.user_id}: ${ROLE_LABEL_FA[normalizeRole(s.role)]}`)
              .join("\n")
          : "کادری ثبت نشده.",
        true,
      );
    }
    await editMessage(chatId, message.message_id, MOD_HELP, {
      reply_markup: keyboard(modKeyboard()),
    });
    return answerCallback(query.id);
  }

  if (data === "panel:security" || data.startsWith("sec:")) {
    if (!hasPermission(role, "security")) return refuse();
    if (data.startsWith("sec:toggle:")) {
      const field = data.split(":")[2]!;
      const settings = await getSettings(chatId);
      await updateSettings(chatId, {
        [field]: !(settings as unknown as Record<string, boolean>)[field],
      });
    }
    if (data === "sec:punish") {
      const settings = await getSettings(chatId);
      await updateSettings(chatId, {
        punish_action: settings.punish_action === "ban" ? "mute" : "ban",
      });
    }
    if (data.startsWith("sec:warns:")) {
      const delta = Number(data.split(":")[2]);
      const settings = await getSettings(chatId);
      await updateSettings(chatId, {
        max_warns: Math.max(1, Math.min(10, settings.max_warns + delta)),
      });
    }
    if (data.startsWith("sec:flood:")) {
      const delta = Number(data.split(":")[2]);
      const settings = await getSettings(chatId);
      await updateSettings(chatId, {
        flood_limit: Math.max(2, Math.min(20, settings.flood_limit + delta)),
      });
    }
    await editMessage(chatId, message.message_id, await renderSecurityPanel(chatId), {
      reply_markup: keyboard(await securityKeyboard(chatId)),
    });
    return answerCallback(query.id);
  }

  if (data === "panel:locks" || data.startsWith("lock:")) {
    if (!hasPermission(role, "locks")) return refuse();
    if (data.startsWith("lock:")) {
      const type = data.split(":")[1]!;
      const settings = await getSettings(chatId);
      if (type === "all" || type === "none") {
        const value = type === "all";
        const locks = Object.fromEntries(LOCK_TYPES.map((k) => [k, value]));
        await updateSettings(chatId, { locks });
      } else {
        const locks = { ...(settings.locks ?? {}), [type]: !settings.locks?.[type] };
        await updateSettings(chatId, { locks });
      }
    }
    await editMessage(chatId, message.message_id, await renderLocksPanel(chatId), {
      reply_markup: keyboard(await locksKeyboard(chatId)),
    });
    return answerCallback(query.id);
  }

  if (data === "panel:admins" || data.startsWith("role:")) {
    if (!hasPermission(role, "manage_admins")) return refuse();
    if (data.startsWith("role:")) {
      return answerCallback(
        query.id,
        `برای دادن نقش ${data.slice(5)} روی پیام کاربر ریپلای کنید و بفرستید:\n/setrole ${data.slice(5)}`,
        true,
      );
    }
    await editMessage(
      chatId,
      message.message_id,
      `<b>👥 مدیریت ادمین‌ها</b>\n\nروی پیام کاربر ریپلای کنید و بزنید:\n<code>/setrole ADMIN</code>\n\nنقش‌های مجاز شما:\n${assignableRoles(role).join("، ")}`,
      { reply_markup: keyboard(adminsKeyboard()) },
    );
    return answerCallback(query.id);
  }

  if (data === "panel:owner" || data.startsWith("own:")) {
    if (!hasPermission(role, "all")) return refuse();
    if (data === "own:workerkey") {
      const { workerKey } = await import("./worker-auth.server");
      return answerCallback(query.id, `کلید استریمر:\n${await workerKey()}`, true);
    }
    if (data.startsWith("own:")) {
      const tips: Record<string, string> = {
        "own:setgroupowner": "روی پیام کاربر ریپلای کنید:\n/setgroupowner",
        "own:coowner": "روی پیام کاربر ریپلای کنید:\n/addcoowner یا /delcoowner",
        "own:groups": "دستور /groups را بفرستید.",
        "own:broadcast": "دستور /broadcast متن پیام را بفرستید.",
      };
      return answerCallback(query.id, tips[data] ?? "", true);
    }
    await editMessage(
      chatId,
      message.message_id,
      `<b>👑 پنل مالک ربات @${BOT_USERNAME}</b>\n\n<code>/setowner</code> ثبت مالک\n<code>/addcoowner</code> / <code>/delcoowner</code>\n<code>/setgroupowner</code>\n<code>/groups</code> | <code>/broadcast</code>\n<code>/workerkey</code> (در پی‌وی)\n<code>/coop on|off</code>`,
      { reply_markup: keyboard(ownerKeyboard()) },
    );
    return answerCallback(query.id);
  }

  return answerCallback(query.id);
}

export const VC_GUIDE =
  "🎙 <b>راهنمای راه‌اندازی ویس‌کال (ویژه مالک)</b>\n\n" +
  "1️⃣ ربات را <b>ادمین</b> کنید و اجازهٔ «دعوت کاربران با لینک» و «مدیریت ویس‌چت» بدهید.\n" +
  "2️⃣ مالک و ادمین‌ها خودکار شناسایی می‌شوند؛ بعد از تغییر ادمین‌ها <code>/sync</code> بزنید.\n" +
  "3️⃣ دستیار ویس خودکار دعوت می‌شود؛ اگر نیامد <code>/vc join</code> بزنید.\n" +
  "4️⃣ روی نام گروه ← ⋮ ← «شروع گفتگوی صوتی / Start Video Chat».\n" +
  "5️⃣ پخش: <code>/play نام آهنگ</code> — پنل لمسی: <code>/mplayer</code>\n" +
  "6️⃣ کنترل: /pause /resume /skip /stop /queue <code>/volume 80</code>\n" +
  "7️⃣ ابزار: <code>/link</code> لینک یک‌بارمصرف — <code>/tag @user</code> — <code>/tagall متن</code>\n\n" +
  "ℹ️ پخش صدا فقط وقتی پخش‌کننده (ورکر) روی گوشی/سرور روشن باشد انجام می‌شود.";

export async function handleUpdate(update: Record<string, any>) {
  if (update["message"]) return handleMessage(update["message"] as TgMessage, false);
  if (update["edited_message"]) return handleMessage(update["edited_message"] as TgMessage, true);
  if (update["callback_query"]) return handleCallback(update["callback_query"]);
  if (update["my_chat_member"]?.chat) {
    const chat = update["my_chat_member"].chat as TgChat;
    if (chat.type !== "private") {
      await ensureGroup(chat.id, chat.title, chat.username);
      const status = update["my_chat_member"].new_chat_member?.status;
      if (status === "administrator" || status === "member") {
        const r = await onBotJoined(chat.id);
        await sendMessage(
          chat.id,
          `✅ ربات فعال شد.\n👑 مالک و ${r.admins} ادمین خودکار شناسایی شدند.\n🎙 دستیار ویس: ${r.assistant === "error" ? "برای ورود دستیار، من را ادمین با دسترسی دعوت کنید" : "در حال ورود"}`,
        );
        await sendMessage(chat.id, VC_GUIDE);
      }
    }
  }
  return undefined;
}

export { tryCall };