// Audio DSP presets + visual themes for the media player.
// Pure data/formatting — consumed by the panels, the router and the
// external voice-chat streamer (which turns the gains into an FFmpeg
// `equalizer=` filter chain).

export type EqBand = { freq: number; gain: number; label: string };

export type EqPreset = {
  id: string;
  label: string;
  emoji: string;
  /** 8-band graphic EQ, gains in dB (-12..+12). */
  bands: EqBand[];
};

const BAND_LABELS = ["32", "64", "125", "250", "500", "1k", "4k", "12k"];
const FREQS = [32, 64, 125, 250, 500, 1000, 4000, 12000];

function preset(id: string, label: string, emoji: string, gains: number[]): EqPreset {
  return {
    id,
    label,
    emoji,
    bands: gains.map((gain, i) => ({ freq: FREQS[i]!, gain, label: BAND_LABELS[i]! })),
  };
}

export const EQ_PRESETS: EqPreset[] = [
  preset("flat", "استاندارد", "🎚", [0, 0, 0, 0, 0, 0, 0, 0]),
  preset("bass", "بیس قوی", "🔊", [8, 7, 5, 2, 0, -1, 0, 1]),
  preset("superbass", "بیس انفجاری", "💥", [12, 10, 7, 3, 0, -2, 1, 3]),
  preset("vocal", "وکال", "🎤", [-3, -2, 0, 3, 5, 5, 2, 0]),
  preset("pop", "پاپ", "🎧", [-1, 1, 3, 4, 3, 1, 2, 3]),
  preset("rock", "راک", "🎸", [5, 4, 1, -1, -2, 1, 4, 5]),
  preset("classic", "کلاسیک", "🎻", [4, 3, 1, 0, -1, 0, 3, 4]),
  preset("persian", "سنتی ایرانی", "🪕", [2, 3, 2, 2, 3, 4, 3, 1]),
  preset("night", "حالت شب", "🌙", [3, 2, 0, 0, 1, 0, -2, -4]),
  preset("radio", "رادیو قدیمی", "📻", [-6, -4, 2, 5, 5, 3, -3, -8]),
  preset("club", "کلاب", "🕺", [7, 6, 3, 0, 1, 2, 4, 5]),
  preset("soft", "ملایم", "🍃", [1, 1, 0, 0, 0, -1, -2, -2]),
];

export function findEq(id?: string | null): EqPreset {
  return EQ_PRESETS.find((p) => p.id === id) ?? EQ_PRESETS[0]!;
}

/** FFmpeg filter chain the streamer can apply verbatim. */
export function eqFilterChain(id: string, bass = 0, speed = 1): string {
  const eq = findEq(id);
  const parts = eq.bands
    .filter((b) => b.gain !== 0 || bass !== 0)
    .map((b) => {
      const boost = b.freq <= 125 ? bass : 0;
      const gain = Math.max(-15, Math.min(15, b.gain + boost));
      return `equalizer=f=${b.freq}:width_type=o:width=2:g=${gain}`;
    });
  if (speed && speed !== 1) parts.push(`atempo=${Math.max(0.5, Math.min(2, speed))}`);
  return parts.join(",");
}

/** Tiny vertical bar-graph of the current EQ curve. */
export function eqVisual(id: string, bass = 0): string {
  const chars = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];
  const eq = findEq(id);
  const row = eq.bands
    .map((b) => {
      const gain = Math.max(-12, Math.min(12, b.gain + (b.freq <= 125 ? bass : 0)));
      const idx = Math.round(((gain + 12) / 24) * (chars.length - 1));
      return chars[idx];
    })
    .join("");
  return `${row}\n${BAND_LABELS.map((l) => l.padEnd(2, " ")).join("")}`;
}

// ------------------------------------------------------------------ themes

export type PlayerTheme = {
  id: string;
  label: string;
  emoji: string;
  filled: string;
  empty: string;
  knob: string;
  frame: [string, string];
  accent: string;
};

export const THEMES: PlayerTheme[] = [
  {
    id: "neon",
    label: "نئون",
    emoji: "🟣",
    filled: "━",
    empty: "─",
    knob: "🟣",
    frame: ["╭─────────────╮", "╰─────────────╯"],
    accent: "💜",
  },
  {
    id: "classic",
    label: "کلاسیک",
    emoji: "⚪️",
    filled: "▬",
    empty: "▬",
    knob: "🔘",
    frame: ["┌─────────────┐", "└─────────────┘"],
    accent: "🎵",
  },
  {
    id: "fire",
    label: "آتش",
    emoji: "🔥",
    filled: "▰",
    empty: "▱",
    knob: "🔥",
    frame: ["🔥🔥🔥🔥🔥🔥🔥", "🔥🔥🔥🔥🔥🔥🔥"],
    accent: "🔥",
  },
  {
    id: "ocean",
    label: "اقیانوس",
    emoji: "🌊",
    filled: "▰",
    empty: "▱",
    knob: "🔵",
    frame: ["🌊🌊🌊🌊🌊🌊🌊", "🌊🌊🌊🌊🌊🌊🌊"],
    accent: "💧",
  },
  {
    id: "gold",
    label: "طلایی",
    emoji: "🟡",
    filled: "═",
    empty: "─",
    knob: "🟠",
    frame: ["✦━━━━━━━━━━━✦", "✦━━━━━━━━━━━✦"],
    accent: "✨",
  },
  {
    id: "minimal",
    label: "مینیمال",
    emoji: "⚫️",
    filled: "•",
    empty: "·",
    knob: "◉",
    frame: ["", ""],
    accent: "◦",
  },
];

export function findTheme(id?: string | null): PlayerTheme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]!;
}

export function themedBar(
  theme: PlayerTheme,
  position: number,
  duration?: number | null,
  width = 14,
) {
  if (!duration || duration <= 0) return theme.empty.repeat(width);
  const filled = Math.max(0, Math.min(width - 1, Math.round((position / duration) * width)));
  return `${theme.filled.repeat(filled)}${theme.knob}${theme.empty.repeat(Math.max(0, width - filled - 1))}`;
}

/** Fake spectrum animation seeded by position so it changes as the track plays. */
export function spectrum(seed: number, width = 16) {
  const chars = ["▁", "▂", "▃", "▄", "▅", "▆", "▇"];
  let value = seed * 9301 + 49297;
  let out = "";
  for (let i = 0; i < width; i += 1) {
    value = (value * 9301 + 49297) % 233280;
    out += chars[Math.floor((value / 233280) * chars.length)];
  }
  return out;
}

// ------------------------------------------------------------ light show

export type LightShow = {
  id: string;
  label: string;
  emoji: string;
  /** animation frames, cycled with the playback position */
  frames: string[];
};

export const LIGHT_SHOWS: LightShow[] = [
  { id: "off", label: "خاموش · Off", emoji: "⚫️", frames: ["▫️▫️▫️▫️▫️▫️▫️▫️"] },
  {
    id: "disco",
    label: "دیسکو · Disco",
    emoji: "🪩",
    frames: [
      "🔴🟠🟡🟢🔵🟣🔴🟠",
      "🟠🟡🟢🔵🟣🔴🟠🟡",
      "🟡🟢🔵🟣🔴🟠🟡🟢",
      "🟢🔵🟣🔴🟠🟡🟢🔵",
    ],
  },
  {
    id: "strobe",
    label: "استروب · Strobe",
    emoji: "⚡️",
    frames: ["⬜️⬛️⬜️⬛️⬜️⬛️⬜️⬛️", "⬛️⬜️⬛️⬜️⬛️⬜️⬛️⬜️"],
  },
  {
    id: "laser",
    label: "لیزر · Laser",
    emoji: "🔺",
    frames: ["🔴▫️▫️▫️▫️▫️▫️🔴", "▫️🔴▫️▫️▫️▫️🔴▫️", "▫️▫️🔴▫️▫️🔴▫️▫️", "▫️▫️▫️🔴🔴▫️▫️▫️"],
  },
  {
    id: "neonwave",
    label: "موج نئون · Neon Wave",
    emoji: "🌈",
    frames: ["🟣🔵🟢🟡🟠🔴🟠🟡", "🔵🟢🟡🟠🔴🟠🟡🟢", "🟢🟡🟠🔴🟠🟡🟢🔵"],
  },
  {
    id: "fireflies",
    label: "شب‌تاب · Fireflies",
    emoji: "✨",
    frames: ["✨▫️▫️✨▫️▫️✨▫️", "▫️✨▫️▫️✨▫️▫️✨", "▫️▫️✨▫️▫️✨▫️▫️"],
  },
  {
    id: "candle",
    label: "شمع · Candle",
    emoji: "🕯",
    frames: ["🕯🟠🟡🟠🕯🟠🟡🟠", "🟠🕯🟠🟡🟠🕯🟠🟡"],
  },
];

export function findLights(id?: string | null): LightShow {
  return LIGHT_SHOWS.find((l) => l.id === id) ?? LIGHT_SHOWS[0]!;
}

/** One animation frame, picked from the playback position so it moves. */
export function lightsFrame(id: string | null | undefined, seed = 0): string {
  const show = findLights(id);
  return show.frames[Math.abs(Math.round(seed)) % show.frames.length]!;
}