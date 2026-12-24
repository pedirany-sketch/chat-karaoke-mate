import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCommand } from "./coop";
import { BOTS } from "./bots";

test("commands addressed to the connected music bot are recognized", () => {
  for (const command of ["sync", "link", "tag"]) {
    assert.equal(parseCommand(`/${command}@Pedimusic_bot`, BOTS["pedi-music"].username)?.command, command);
    assert.equal(parseCommand(`/${command}@Pedimusic_bot`)?.explicit, true);
    assert.equal(parseCommand(`/${command}@PediMusicPlayerBot`, "PediMusicPlayerBot")?.command, command);
  }
});
test("commands for another bot are ignored", () => {
  assert.equal(parseCommand("/sync@PediBoy_bot", BOTS["pedi-music"].username), null);
});
test("Telegram active usernames match case-insensitively without answering other bots", () => {
  assert.equal(parseCommand("/sync@PEDIMUSIC_BOT", ["Pedimusic_bot", "music_alias_bot"])?.command, "sync");
  assert.equal(parseCommand("/sync@music_alias_bot", ["Pedimusic_bot", "music_alias_bot"])?.command, "sync");
  assert.equal(parseCommand("/sync@unrelated_bot", ["Pedimusic_bot", "music_alias_bot"]), null);
});