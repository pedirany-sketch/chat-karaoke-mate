import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "پنل ادمین پدی موزیک | گروه‌ها و پخش زنده" },
      { name: "description", content: "مدیریت گروه‌ها، حساب دستیار ویس‌چت و پخش زنده پدی موزیک از مرورگر." },
      { property: "og:title", content: "پنل ادمین پدی موزیک" },
      { property: "og:description", content: "گروه‌ها، دستیار و صف پخش را از مرورگر کنترل کنید." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
});

type Group = { chat_id: number; title: string | null; username: string | null; assistant_status: string | null };
type State = {
  voice_worker_id: string | null;
  worker_seen_at: string | null;
  status: string;
  volume: number;
  streamer_online: boolean;
  assistant_status: string | null;
  assistant_error: string | null;
  current: { title: string } | null;
  queue: { id: number; title: string; by: string | null }[];
};

async function call(payload: Record<string, unknown>) {
  const res = await fetch("/api/public/player/console", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as { ok?: boolean; error?: string; groups?: Group[]; state?: State };
}

function AdminPage() {
  const [key, setKey] = useState("");
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [chat, setChat] = useState<number | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [worker, setWorker] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("pedi_admin_key");
    if (saved) setKey(saved);
  }, []);

  const run = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setMsg(null);
    const data = await call({ worker_key: key.trim(), ...payload });
    setBusy(false);
    if (data.error) setMsg(data.error);
    if (data.groups) setGroups(data.groups);
    if (data.state) setState(data.state);
    return data;
  };

  const login = async () => {
    const d = await run({ action: "groups" });
    if (d.ok) localStorage.setItem("pedi_admin_key", key.trim());
  };

  const pick = (id: number) => {
    setChat(id);
    void run({ action: "status", chat_id: id });
  };

  useEffect(() => {
    if (!chat) return;
    const t = setInterval(() => void call({ worker_key: key.trim(), action: "status", chat_id: chat }).then((d) => d.state && setState(d.state)), 8000);
    return () => clearInterval(t);
  }, [chat, key]);

  const btn = "rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50";
  const ghost = "rounded-md border border-border px-3 py-2 text-sm disabled:opacity-50";

  return (
    <main dir="rtl" className="mx-auto max-w-5xl space-y-6 p-4 text-foreground">
      <h1 className="text-2xl font-bold">پنل ادمین پدی موزیک</h1>

      <section className="flex gap-2 rounded-lg border border-border bg-card p-4">
        <input type="password" aria-label="کلید ورکر" value={key} onChange={(e) => setKey(e.target.value)} placeholder="کلید ورکر (worker key)" className="flex-1 rounded-md border border-input bg-background px-3 py-2" />
        <button className={btn} disabled={busy || key.length < 10} onClick={login}>ورود</button>
      </section>

      {msg && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{msg}</p>}

      {groups && (
        <div className="grid gap-4 md:grid-cols-[260px_1fr]">
          <aside className="space-y-2 rounded-lg border border-border bg-card p-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">گروه‌ها ({groups.length})</h2>
              <button className={ghost} onClick={() => void run({ action: "groups" })}>↻</button>
            </div>
            {groups.map((g) => (
              <button key={g.chat_id} onClick={() => pick(g.chat_id)} className={`block w-full rounded-md p-2 text-right text-sm ${chat === g.chat_id ? "bg-accent text-accent-foreground" : "hover:bg-muted"}`}>
                <div className="font-medium">{g.title ?? g.chat_id}</div>
                <div className="text-xs text-muted-foreground">دستیار: {g.assistant_status ?? "none"}</div>
              </button>
            ))}
          </aside>

          {chat && state ? (
            <section className="space-y-4 rounded-lg border border-border bg-card p-4">
              <div className="flex flex-wrap gap-3 text-sm">
                <span className={state.streamer_online ? "text-primary" : "text-destructive"}>● پخش‌کننده {state.streamer_online ? "آنلاین" : "آفلاین"}</span>
                <span>وضعیت: {state.status}</span>
                <span>دستیار: {state.assistant_status ?? "none"}</span>
                <span>صدا: {state.volume}%</span>
              </div>
              {state.assistant_error && <p className="text-xs text-destructive">{state.assistant_error}</p>}
              {!state.streamer_online && <p className="text-sm text-muted-foreground">برای ورود خودکار دستیار، پخش‌کننده باید روی سرور یا ترموکس با حساب تلگرامِ دستیار روشن باشد. دعوت، حساب جدید نمی‌سازد؛ از حسابی که به پخش‌کننده وصل کرده‌اید استفاده می‌کند.</p>}

              <form className="space-y-2 rounded-md border border-border p-3" onSubmit={(e) => { e.preventDefault(); void run({ action: "assign_worker", chat_id: chat, worker_id: worker }); }}>
                <h2 className="font-semibold">پخش‌کنندهٔ گروه</h2>
                <p className="text-xs text-muted-foreground">تخصیص فعلی: {state.voice_worker_id || "مشترک"} · آخرین ارتباط: {state.worker_seen_at ? new Date(state.worker_seen_at).toLocaleString("fa-IR") : "ثبت نشده"}</p>
                <p className="text-xs text-muted-foreground">برای پخش‌کنندهٔ اختصاصی، شناسهٔ WORKER_ID آن را وارد کنید. خالی یعنی مشترک؛ صف هر گروه همیشه جداست.</p>
                <input aria-label="شناسه پخش‌کننده" value={worker} onChange={(e) => setWorker(e.target.value)} placeholder="خالی = مشترک" dir="ltr" className="w-full rounded-md border border-input bg-background px-3 py-2" />
                <button className={ghost} disabled={busy}>ثبت پخش‌کننده</button>
              </form>

              <div className="flex gap-2">
                <button className={ghost} disabled={busy} onClick={() => void run({ action: "assistant", chat_id: chat })}>دعوت دستیار</button>
                <button className={ghost} disabled={busy} onClick={() => void run({ action: "ping", chat_id: chat })}>تست اتصال</button>
              </div>

              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run({ action: "play", chat_id: chat, query }).then((d) => d.ok && setQuery("")); }}>
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="نام آهنگ یا لینک" className="flex-1 rounded-md border border-input bg-background px-3 py-2" />
                <button className={btn} disabled={busy || !query.trim()}>▶ پخش</button>
              </form>

              <div className="flex flex-wrap gap-2">
                {(["pause", "resume", "skip", "stop"] as const).map((a) => (
                  <button key={a} className={ghost} disabled={busy} onClick={() => void run({ action: a, chat_id: chat })}>
                    {{ pause: "⏸ توقف", resume: "▶ ادامه", skip: "⏭ بعدی", stop: "⏹ پایان" }[a]}
                  </button>
                ))}
                <input type="range" min={0} max={100} defaultValue={state.volume} onMouseUp={(e) => void run({ action: "volume", chat_id: chat, volume: Number(e.currentTarget.value) })} onTouchEnd={(e) => void run({ action: "volume", chat_id: chat, volume: Number(e.currentTarget.value) })} />
              </div>

              <div>
                <h3 className="font-semibold">در حال پخش</h3>
                <p className="text-sm">{state.current?.title ?? "—"}</p>
                <h3 className="mt-3 font-semibold">صف</h3>
                <ol className="list-decimal pr-5 text-sm">
                  {state.queue.map((t) => <li key={t.id}>{t.title} <span className="text-muted-foreground">· {t.by}</span></li>)}
                </ol>
              </div>
            </section>
          ) : (
            <p className="text-muted-foreground">یک گروه انتخاب کنید.</p>
          )}
        </div>
      )}
    </main>
  );
}