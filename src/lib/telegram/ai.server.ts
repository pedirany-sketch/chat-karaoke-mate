// AI helpers through the Lovable AI gateway.
// Used for (1) smart spam/toxicity scoring that regexes cannot catch and
// (2) a small in-group assistant + music metadata cleanup.

const AI_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const MODEL = "google/gemini-2.5-flash";

type ChatMessage = { role: "system" | "user"; content: string };

async function chat(
  messages: ChatMessage[],
  maxTokens = 400,
  model: string = MODEL,
): Promise<string | null> {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) return null;
  try {
    const response = await fetch(AI_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages, max_tokens: maxTokens }),
    });
    if (!response.ok) {
      console.error(`[ai] request failed [${response.status}]: ${await response.text()}`);
      return null;
    }
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() ?? null;
  } catch (error) {
    console.error("[ai] soft-fail", error);
    return null;
  }
}

export type AiVerdict = { score: number; reason: string } | null;

/** Semantic spam / scam / insult detection for messages the rules engine let pass. */
export async function aiModerate(text: string): Promise<AiVerdict> {
  if (text.trim().length < 12) return null;
  const raw = await chat(
    [
      {
        role: "system",
        content:
          "You are a Telegram group moderator for Persian and English chats. " +
          "Rate the message for spam, scam, crypto pump, adult content, insult or harassment. " +
          'Reply ONLY with compact JSON: {"score":0..1,"reason":"<short Persian reason>"}. ' +
          "Normal chat, jokes and music requests must score below 0.3.",
      },
      { role: "user", content: text.slice(0, 900) },
    ],
    120,
  );
  if (!raw) return null;
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as { score?: number; reason?: string };
    const score = Number(parsed.score);
    if (!Number.isFinite(score)) return null;
    return {
      score: Math.max(0, Math.min(1, score)),
      reason: String(parsed.reason ?? "محتوای نامناسب").slice(0, 120),
    };
  } catch {
    return null;
  }
}

/** Small group assistant used by /ask. */
export async function aiAsk(question: string): Promise<string | null> {
  return chat(
    [
      {
        role: "system",
        content:
          "تو دستیار یک گروه تلگرامی فارسی‌زبان هستی. کوتاه، دقیق و خودمانی جواب بده. " +
          "حداکثر ۶ خط. از HTML ساده تلگرام (<b>) استفاده کن، مارک‌داون ننویس.",
      },
      { role: "user", content: question.slice(0, 1200) },
    ],
    500,
  );
}

/** Cleans a free-text music request into a nice "Artist — Title". */
export async function aiTrackTitle(query: string): Promise<string | null> {
  const raw = await chat(
    [
      {
        role: "system",
        content:
          'Normalize a music request into "Artist — Title". If you cannot tell, echo the input cleaned up. ' +
          "Reply with the single line only, no quotes, no explanation.",
      },
      { role: "user", content: query.slice(0, 200) },
    ],
    60,
  );
  return raw ? raw.split("\n")[0]!.slice(0, 120) : null;
}

/** Suggests similar tracks for autoplay when the queue runs dry. */
export async function aiSuggestTracks(seed: string, count = 3): Promise<string[]> {
  const raw = await chat(
    [
      {
        role: "system",
        content: `Suggest ${count} songs similar to the given one. Reply with one "Artist — Title" per line, nothing else.`,
      },
      { role: "user", content: seed.slice(0, 200) },
    ],
    200,
  );
  if (!raw) return [];
  return raw
    .split("\n")
    .map((line) => line.replace(/^[\s\d.\-*)]+/, "").trim())
    .filter((line) => line.length > 2)
    .slice(0, count);
}

/** Grok-flavoured assistant: witty, blunt, bilingual. Falls back to the
 *  default gateway model when the Grok model is not available. */
export async function aiGrok(question: string): Promise<string | null> {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        "تو «گرگ» هستی: یک هوش مصنوعی باهوش، رک، بامزه و کمی گستاخ برای یک گروه تلگرامی فارسی. " +
        "کوتاه جواب بده (حداکثر ۶ خط)، بی‌ادبی و توهین ممنوع. از HTML سادهٔ تلگرام (<b>) استفاده کن.",
    },
    { role: "user", content: question.slice(0, 1200) },
  ];
  return (await chat(messages, 500, "x-ai/grok-4-fast")) ?? (await chat(messages, 500));
}