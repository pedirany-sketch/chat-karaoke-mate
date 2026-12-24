// Shared secrets derived from the Telegram connection key.
// Nothing here is ever sent to the browser.

import { createHash, timingSafeEqual } from "crypto";

function connectionKey() {
  const key = process.env["TELEGRAM_API_KEY"];
  if (!key) throw new Error("TELEGRAM_API_KEY is not configured");
  return key;
}

/** Secret token Telegram echoes back on every webhook delivery (legacy route). */
export function webhookSecret() {
  return createHash("sha256").update(`telegram-webhook:${connectionKey()}`).digest("base64url");
}

/**
 * Per-bot webhook secret. Derived from that bot's own token when it has one,
 * so the two bots can never validate each other's deliveries.
 */
export function botWebhookSecret(botId: string, tokenEnv: string) {
  const seed = process.env[tokenEnv] ?? connectionKey();
  return secretFromSeed(botId, seed);
}

/** Same derivation, but for a token that was saved through the /setup page. */
export function secretFromSeed(botId: string, seed: string) {
  return createHash("sha256")
    .update(`telegram-webhook:${botId}:${seed}`)
    .digest("base64url");
}

/** Resolves the token (env first, then the saved one) and derives the secret. */
export async function resolvedBotWebhookSecret(botId: string, tokenEnv: string) {
  const { resolveBotToken } = await import("./tg.server");
  const { isBotId } = await import("./bots");
  const saved = isBotId(botId) ? await resolveBotToken(botId) : null;
  return secretFromSeed(botId, saved ?? process.env[tokenEnv] ?? connectionKey());
}

/** Key handed to the external voice-chat streamer (pytgcalls worker). */
export async function workerKey() {
  return createHash("sha256").update(`player-worker:${connectionKey()}`).digest("base64url");
}

export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}