import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Pause, Play, SkipForward, Square, Volume1, Volume2 } from "lucide-react";

export const Route = createFileRoute("/m")({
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
  const res = await fetch("/api/public/player/console", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as { ok?: boolean; error?: string; state?: State };
}

function MobilePlayer() {
  const { chat } = Route.useSearch();
  const [key, setKey] = useState("");
  const [authed, setAuthed] = useState(false);
  const [state, setState] = useState<State | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const run = useCallback(
    async (payload: Record<string, unknown>, k = key) => {
      if (!chat) return {};
      setBusy(true);
      setMsg(null);
      const d = await call({ worker_key: k.trim(), chat_id: chat, ...payload });
      setBusy(false);
      if (d.error) setMsg(d.error);
      if (d.state) setState(d.state);
      return d;
    },
    [chat, key],
  );

  useEffect(() => {
    (window as unknown as { Telegram?: { WebApp?: { ready: () => void; expand: () => void } } }).Telegram?.WebApp?.expand?.();
    const saved = localStorage.getItem("pedi_admin_key");
    if (saved) {
      setKey(saved);
      void run({ action: "status" }, saved).then((d) => d.ok !== false && d.state && setAuthed(true));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat]);

  useEffect(() => {
    if (!authed) return;
    const t = setInterval(() => void call({ worker_key: key.trim(), chat_id: chat, action: "status" }).then((d) => d.state && setState(d.state)), 6000);
    return () => clearInterval(t);
  }, [authed, key, chat]);

  const login = async () => {
    const d = await run({ action: "status" });
    if (d.state) {
      localStorage.setItem("pedi_admin_key", key.trim());
      setAuthed(true);
    }
  };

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

      {!authed ? (
        <section className="space-y-3 rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">کلید ورکر را یک بار وارد کنید.</p>
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="کلید ورکر" className="w-full rounded-md border border-input bg-background px-3 py-3" />
          <button className="w-full rounded-md bg-primary py-3 font-semibold text-primary-foreground disabled:opacity-50" disabled={busy || key.length < 10} onClick={login}>ورود</button>
        </section>
      ) : (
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
      )}
    </main>
  );
}