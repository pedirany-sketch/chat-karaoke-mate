// Bot registry — the Pedi ecosystem runs two independent Telegram bots that
// share this codebase but never share a token, a webhook secret, or a handler.
//
//  • pedi-music : the media-player / guardian bot (@Pedimusic_bot)
//  • pedi       : the companion bot (Pedi Boy / Pedi Girl personas)
//
// A capability list decides which commands a given bot is even allowed to see,
// so both bots can sit in the same group without answering the same message.

export type Capability = "music" | "moderation" | "security" | "game" | "premium" | "persona";

export type BotId = "pedi-music" | "pedi";

export type BotDef = {
  id: BotId;
  /** Env var holding the direct Bot API token. */
  tokenEnv: string;
  /** Fallback: use the Lovable Telegram connector gateway when no token is set. */
  gatewayFallback: boolean;
  username: string;
  labelFa: string;
  labelEn: string;
  capabilities: Capability[];
};

export const BOTS: Record<BotId, BotDef> = {
  "pedi-music": {
    id: "pedi-music",
    tokenEnv: "PEDI_MUSIC_BOT_TOKEN",
    gatewayFallback: true,
    username: "Pedimusic_bot",
    labelFa: "پدی موزیک",
    labelEn: "Pedi Music",
    capabilities: ["music", "moderation", "security", "game", "premium"],
  },
  pedi: {
    id: "pedi",
    tokenEnv: "PEDI_BOT_TOKEN",
    gatewayFallback: false,
    username: "PediBoy_bot",
    labelFa: "پدی",
    labelEn: "Pedi",
    capabilities: ["persona", "game", "premium"],
  },
};

export const DEFAULT_BOT: BotId = "pedi-music";

export function isBotId(value: string): value is BotId {
  return value === "pedi" || value === "pedi-music";
}

export function botDef(id: BotId): BotDef {
  return BOTS[id];
}

export function hasCapability(id: BotId, capability: Capability) {
  return BOTS[id].capabilities.includes(capability);
}

/** Which capability a command belongs to. Unlisted commands are always allowed. */
export const COMMAND_CAPABILITY: Record<string, Capability> = {
  play: "music",
  pause: "music",
  resume: "music",
  skip: "music",
  stop: "music",
  queue: "music",
  np: "music",
  volume: "music",
  repeat: "music",
  shuffle: "music",
  clear: "music",
  eq: "music",
  theme: "music",
  bass: "music",
  speed: "music",
  seek: "music",
  vc: "music",
  vmute: "music",
  mplayer: "music",
  lights: "music",
  playnext: "music",
  jump: "music",
  remove: "music",
  djonly: "music",
  suggest: "music",
  ban: "moderation",
  unban: "moderation",
  kick: "moderation",
  mute: "moderation",
  unmute: "moderation",
  warn: "moderation",
  unwarn: "moderation",
  purge: "moderation",
  sync: "moderation",
  link: "moderation",
  tag: "moderation",
  tagall: "moderation",
  lock: "security",
  unlock: "security",
  filter: "security",
  unfilter: "security",
  game: "game",
  race: "game",
  top: "game",
  premium: "premium",
  buy: "premium",
  memory: "persona",
  forget: "persona",
  ask: "persona",
  grok: "persona",
};

export function botHandlesCommand(id: BotId, command: string) {
  const capability = COMMAND_CAPABILITY[command];
  if (!capability) return true;
  // `ask` is available on the music bot too (AI helper already shipped there).
  if (command === "ask" || command === "grok") return true;
  return hasCapability(id, capability);
}