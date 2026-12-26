import { createHmac, timingSafeEqual } from "node:crypto";

export const TELEGRAM_OWNER_ID = "5903032289";
const MAX_INIT_AGE_SECONDS = 5 * 60;

function equalHex(a: string, b: string) {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) return false;
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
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
