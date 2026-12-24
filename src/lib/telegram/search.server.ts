// Track resolution: direct links stay as-is, plain text is resolved to a
// playable audio URL through the public iTunes search catalog (30s previews).

export type FoundTrack = {
  title: string;
  url: string;
  duration: number | null;
  artwork: string | null;
  preview: boolean;
};

const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)(\?|$)/i;

export function directAudioUrl(query: string): FoundTrack | null {
  const trimmed = query.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  if (!AUDIO_EXT.test(trimmed)) return null;
  return {
    title: decodeURIComponent(trimmed.split("/").pop() || trimmed).slice(0, 100),
    url: trimmed,
    duration: null,
    artwork: null,
    preview: false,
  };
}

export async function searchTrack(query: string): Promise<FoundTrack | null> {
  const direct = directAudioUrl(query);
  if (direct) return direct;

  const term = query.trim().slice(0, 120);
  if (!term || /^https?:\/\//i.test(term)) return null;

  try {
    const res = await fetch(
      `https://itunes.apple.com/search?media=music&limit=1&term=${encodeURIComponent(term)}`,
      { headers: { Accept: "application/json" } },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: Array<{
        trackName?: string;
        artistName?: string;
        previewUrl?: string;
        trackTimeMillis?: number;
        artworkUrl100?: string;
      }>;
    };
    const hit = data.results?.[0];
    if (!hit?.previewUrl) return null;
    return {
      title: [hit.artistName, hit.trackName].filter(Boolean).join(" — ").slice(0, 100) || term,
      url: hit.previewUrl,
      duration: 30,
      artwork: hit.artworkUrl100?.replace("100x100", "600x600") ?? null,
      preview: true,
    };
  } catch {
    return null;
  }
}