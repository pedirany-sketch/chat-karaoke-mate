import { createHmac, timingSafeEqual } from "node:crypto";
import { resolveBotToken } from "@/lib/telegram/tg.server";

export const TELEGRAM_OWNER_ID = "5903032289";
export const TELEGRAM_SESSION_COOKIE = "pedi_telegram_owner_session";
export const TELEGRAM_SESSION_MAX_AGE = 8 * 60 * 60;
const MAX_INIT_AGE_SECONDS = 5 * 60;
const APP_ORIGIN = "https://chat-karaoke-mate.lovable.app";

function equalHex(a: string, b: string) {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) return false;
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

export function isTrustedAppRequest(request: Request) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  return origin === APP_ORIGIN && (!fetchSite || fetchSite === "same-origin");
}

/** Pure Telegram WebApp HMAC and freshness validation, separated for deterministic tests. */
export function validateTelegramInitData(initData: string, botToken: string, now = Math.floor(Date.now() / 1000)) {
  if (!botToken || !initData || initData.length > 8192) return null;
  const params = new URLSearchParams(initData);
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length) return null;
  const hash = params.get("hash") ?? "";
  const authDate = Number(params.get("auth_date"));
  if (!Number.isSafeInteger(authDate) || authDate > now + 30 || now - authDate > MAX_INIT_AGE_SECONDS) return null;

  const userRaw = params.get("user");
  if (!userRaw) return null;
  let user: { id?: number; is_bot?: boolean };
  try { user = JSON.parse(userRaw); } catch { return null; }
  if (user.id !== Number(TELEGRAM_OWNER_ID) || user.is_bot === true) return null;

  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  return equalHex(hash, expected) ? TELEGRAM_OWNER_ID : null;
}

export async function verifyTelegramInitData(initData: string) {
  const botToken = await resolveBotToken("pedi-music");
  const telegramId = botToken ? validateTelegramInitData(initData, botToken) : null;
  return telegramId ? { telegramId, botToken: botToken! } : null;
}

export function createTelegramSession(botToken: string) {
  const payload = Buffer.from(JSON.stringify({
    v: 1,
    telegramId: TELEGRAM_OWNER_ID,
    exp: Math.floor(Date.now() / 1000) + TELEGRAM_SESSION_MAX_AGE,
  })).toString("base64url");
  const signature = createHmac("sha256", botToken)
    .update(`pedi-music-owner-session:${payload}`)
    .digest("base64url");
  return `${payload}.${signature}`;
}

export async function verifyTelegramSession(request: Request) {
  const cookie = request.headers.get("cookie") ?? "";
  const token = cookie.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${TELEGRAM_SESSION_COOKIE}=`))
    ?.slice(TELEGRAM_SESSION_COOKIE.length + 1);
  if (!token || token.length > 2048) return null;

  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const botToken = await resolveBotToken("pedi-music");
  if (!botToken) return null;
  const expected = createHmac("sha256", botToken)
    .update(`pedi-music-owner-session:${payload}`)
    .digest("base64url");
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      v?: number; telegramId?: string; exp?: number;
    };
    if (data.v !== 1 || data.telegramId !== TELEGRAM_OWNER_ID ||
        !Number.isSafeInteger(data.exp) || (data.exp ?? 0) <= Math.floor(Date.now() / 1000)) return null;
    return { telegramId: TELEGRAM_OWNER_ID, role: "owner" as const };
  } catch { return null; }
}

export function telegramSessionCookie(value: string) {
  return `${TELEGRAM_SESSION_COOKIE}=${value}; Path=/; Max-Age=${TELEGRAM_SESSION_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearTelegramSessionCookie() {
  return `${TELEGRAM_SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}
