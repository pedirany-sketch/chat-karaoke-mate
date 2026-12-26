import { authenticatedApi } from "@/lib/auth/api";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Pause, Play, SkipForward, Square, Volume1, Volume2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/m")({
  validateSearch: (s: Record<string, unknown>) => ({ chat: s['chat'] ? Number(s['chat']) : undefined }),
  head: () => ({
    meta: [
      { title: "پنل موبایل پخش | پدی موزیک" },
      { name: "description", content: "کنترل لمسی پخش و مکث آهنگ در ویس‌چت گروه تلگرام." },
      { property: "og:title", content: "پنل موبایل پخش پدی موزیک" },
      { property: "og:description", content: "پخش، مکث و صف آهنگ ویس‌چت گروه را از گوشی کنترل کنید." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MobilePlayer,
});

type State = {
  status: string;
  volume: number;
  streamer_online: boolean;
  current: { title: string } | null;
  queue: { id: number; title: string; by: string | null }[];
};

async function call(payload: Record<string, unknown>) {
  return authenticatedApi<{ ok?: boolean; error?: string; state?: State }>("/api/public/player/console", payload);
}

function MobilePlayer() {
  const { chat } = Route.useSearch();
  const [state, setState] = useState<State | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const run = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!chat) return {};
      setBusy(true);
      setMsg(null);
      const d = await call({ chat_id: chat, ...payload });
      setBusy(false);
      if (d.error) setMsg(d.error);
      if (d.state) setState(d.state);
      return d;
    },
    [chat],
  );

  useEffect(() => {
    (window as unknown as { Telegram?: { WebApp?: { ready: () => void; expand: () => void } } }).Telegram?.WebApp?.expand?.();
    void run({ action: "status" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat]);

  useEffect(() => {
    if (!chat) return;
    const t = setInterval(() => void call({ chat_id: chat, action: "status" }).then((d) => d.state && setState(d.state)), 6000);
    return () => clearInterval(t);
  }, [chat]);

  if (!chat)
    return <main dir="rtl" className="p-6 text-center text-muted-foreground">این صفحه را از دکمهٔ «پنل موبایل پخش» داخل گروه باز کنید.</main>;

  const playing = state?.status === "playing";

  return (
    <main dir="rtl" className="mx-auto flex min-h-screen max-w-md flex-col gap-4 bg-background p-4 text-foreground">
      <header className="flex items-center justify-between">
        <h1 className="text-lg font-bold">🎧 پدی موزیک</h1>
        {state && (
          <span className={`text-xs ${state.streamer_online ? "text-primary" : "text-destructive"}`}>
            ● {state.streamer_online ? "ویس‌چت وصل" : "پخش‌کننده خاموش"}
          </span>
        )}
      </header>

      {msg && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{msg}</p>}

      {
        <>
          <section className="rounded-2xl border border-border bg-card p-6 text-center">
            <p className="text-xs text-muted-foreground">در حال پخش</p>
            <p className="mt-2 min-h-12 text-lg font-semibold">{state?.current?.title ?? "چیزی پخش نمی‌شود"}</p>
            <div className="mt-6 flex items-center justify-center gap-6">
              <button aria-label="توقف کامل" disabled={busy} onClick={() => void run({ action: "stop" })} className="rounded-full border border-border p-4 disabled:opacity-50"><Square className="h-6 w-6" /></button>
              <button aria-label={playing ? "مکث" : "پخش"} disabled={busy} onClick={() => void run({ action: playing ? "pause" : "resume" })} className="rounded-full bg-primary p-6 text-primary-foreground disabled:opacity-50">
                {playing ? <Pause className="h-10 w-10" /> : <Play className="h-10 w-10" />}
              </button>
              <button aria-label="بعدی" disabled={busy} onClick={() => void run({ action: "skip" })} className="rounded-full border border-border p-4 disabled:opacity-50"><SkipForward className="h-6 w-6" /></button>
            </div>
            <div className="mt-6 flex items-center gap-3">
              <Volume1 className="h-5 w-5" />
              <input key={state?.volume} type="range" min={0} max={100} defaultValue={state?.volume ?? 100} className="flex-1" onPointerUp={(e) => void run({ action: "volume", volume: Number(e.currentTarget.value) })} />
              <Volume2 className="h-5 w-5" />
            </div>
          </section>

          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run({ action: "play", query }).then((d) => d.ok && setQuery("")); }}>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="نام آهنگ یا لینک" className="flex-1 rounded-md border border-input bg-background px-3 py-3" />
            <button className="rounded-md bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50" disabled={busy || !query.trim()}>پخش</button>
          </form>

          <section className="rounded-xl border border-border bg-card p-4">
            <h2 className="mb-2 font-semibold">صف ({state?.queue.length ?? 0})</h2>
            <ol className="list-decimal space-y-1 pr-5 text-sm">
              {state?.queue.map((t) => <li key={t.id}>{t.title}</li>)}
            </ol>
          </section>
        </>
      }
    </main>
  );
}