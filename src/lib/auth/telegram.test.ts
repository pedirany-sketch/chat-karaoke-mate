import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { TELEGRAM_OWNER_ID, validateTelegramInitData } from "./telegram-validation";

const botToken = "123456:synthetic-test-token";
const now = 1_800_000_000;

function signedInitData(userId = Number(TELEGRAM_OWNER_ID), authDate = now) {
  const params = new URLSearchParams({
    auth_date: String(authDate),
    query_id: "AAEAA-test-query",
    user: JSON.stringify({ id: userId, first_name: "Test", is_bot: false }),
  });
  const check = [...params.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`).join("\n");
  const secret = createHmac("sha256", botToken).update("WebAppData").digest();
  const hash = createHmac("sha256", secret).update(check).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

test("accepts valid fresh initData for the configured owner", () => {
  assert.equal(validateTelegramInitData(signedInitData(), botToken, now), TELEGRAM_OWNER_ID);
});
test("rejects a different Telegram account even with a valid signature", () => {
  assert.equal(validateTelegramInitData(signedInitData(123456), botToken, now), null);
});
test("rejects stale and future initData", () => {
  assert.equal(validateTelegramInitData(signedInitData(Number(TELEGRAM_OWNER_ID), now - 301), botToken, now), null);
  assert.equal(validateTelegramInitData(signedInitData(Number(TELEGRAM_OWNER_ID), now + 31), botToken, now), null);
});
test("rejects altered data and a wrong bot token", () => {
  const valid = signedInitData();
  assert.equal(validateTelegramInitData(valid.replace("query_id=AAEAA-test-query", "query_id=forged"), botToken, now), null);
  assert.equal(validateTelegramInitData(valid, "wrong-token", now), null);
});
test("rejects duplicated query parameters", () => {
  assert.equal(validateTelegramInitData(`${signedInitData()}&auth_date=${now}`, botToken, now), null);
});
