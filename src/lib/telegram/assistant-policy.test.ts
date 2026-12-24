import { test } from "node:test";
import assert from "node:assert/strict";
import { assistantIsMember, reusableInvitation } from "./assistant-policy";

const now = Date.parse("2026-12-21T12:00:00Z");
test("a pending fresh invite is reused to avoid duplicates", () => {
  assert.equal(reusableInvitation("2026-12-21T11:59:00Z", true, false, now), true);
});
test("expired invitations can be retried", () => {
  assert.equal(reusableInvitation("2026-11-27T12:00:00Z", true, false, now), false);
});
test("missing jobs and explicit retries create a new invitation", () => {
  assert.equal(reusableInvitation("2026-12-21T11:59:00Z", false, false, now), false);
  assert.equal(reusableInvitation("2026-12-21T11:59:00Z", true, true, now), false);
});
test("missing or invalid timestamps do not trap onboarding", () => {
  assert.equal(reusableInvitation(null, true, false, now), false);
  assert.equal(reusableInvitation("invalid", true, false, now), false);
});
test("only actual members can be treated as joined", () => {
  assert.equal(assistantIsMember("administrator"), true);
  assert.equal(assistantIsMember("member"), true);
  assert.equal(assistantIsMember("left"), false);
  assert.equal(assistantIsMember("kicked"), false);
});