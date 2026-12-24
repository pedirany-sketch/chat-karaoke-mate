import { test } from "node:test";
import assert from "node:assert/strict";
import { preferredToken, workerCanServe, webhookMatches, tokenMatchesBot } from "./connection-policy";

test("a newly saved token supersedes the old environment token", () => {
  assert.equal(preferredToken("new", "old"), "new");
  assert.equal(preferredToken(null, "old"), "old");
});
test("shared groups accept workers while dedicated groups reject other workers", () => {
  assert.equal(workerCanServe(null, "shared"), true);
  assert.equal(workerCanServe("group-a", "group-a"), true);
  assert.equal(workerCanServe("group-a", "group-b"), false);
});
test("a webhook on another host is not connected to this site", () => {
  assert.equal(webhookMatches("https://other.test/api/public/telegram/pedi-music", "https://main.test/api/public/telegram/pedi-music"), false);
  assert.equal(webhookMatches("https://main.test/hook", "https://main.test/hook"), true);
});
test("music token must belong to the owner's requested bot", () => {
  assert.equal(tokenMatchesBot("pedi-music", "Pedimusic_bot"), true);
  assert.equal(tokenMatchesBot("pedi-music", "PediMusicPlayerBot"), false);
  assert.equal(tokenMatchesBot("pedi-music"), false);
});