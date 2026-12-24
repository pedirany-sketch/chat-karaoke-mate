import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

export const Route = createFileRoute("/setup")({
  head: () => ({
    meta: [
      { title: "تنظیم توکن ربات‌ها | پدی و پدی موزیک" },
      {
        name: "description",
        content:
          "کنسول مالک: وارد کردن توکن ربات پدی و پدی موزیک و ثبت خودکار وب‌هوک‌ها بدون تداخل هندلرها.",
      },
      { property: "og:title", content: "تنظیم توکن ربات‌ها | پدی و پدی موزیک" },
      {
        property: "og:description",
        content: "توکن هر ربات را وارد کنید تا وب‌هوک اختصاصی آن خودکار روی تلگرام ثبت شود.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SetupPage,
});

type BotStatus = {
  id: string;
  label_fa: string;
  label_en: string;
  username: string;
  env_var: string;
  last_update_at: string | null;
  updates_count: number;
  token_source: "env" | "saved" | "none";
  webhook_url: string;
  live_username?: string | null;
  webhook?: { url: string; pending: number; last_error: string | null; connected: boolean } | null;
  error?: string | null;
};

async function api(payload: Record<string, unknown>) {
  const res = await fetch("/api/public/telegram/tokens", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as { ok?: boolean; error?: string; bots?: BotStatus[] };
}

function SetupPage() {
  const [key, setKey] = useState("");
  const [bots, setBots] = useState<BotStatus[] | null>(null);
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (label: string, payload: Record<string, unknown>, okText: string) => {
    setBusy(label);
    setError(null);
    setMessage(null);
    const data = await api({ worker_key: key.trim(), ...payload });
    setBusy(null);
    if (data.bots) setBots(data.bots);
    if (data.error) setError(data.error);
    else setMessage(okText);
  };

  return (
    <main className="min-h-screen bg-background text-foreground" dir="rtl">
      <section className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="text-3xl font-bold">کنسول توکن ربات‌ها</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          توکن هر ربات را وارد کنید؛ اعتبارش با تلگرام چک می‌شود، امن روی سرور ذخیره می‌شود و وب‌هوک
          اختصاصی همان ربات خودکار ثبت می‌گردد. <span className="opacity-70">/ Enter each bot token —
          it is verified, stored server-side and its own webhook is registered automatically.</span>
        </p>

        <p className="mt-4 text-sm text-muted-foreground">برای ربات موزیک، توکن @Pedimusic_bot را همین‌جا وارد کنید، نه در گفتگو. نام فعلی تا ثبت توکن معتبر تغییر نمی‌کند.</p>

        <div className="mt-8 rounded-xl border border-border p-5">
          <label className="text-sm font-semibold" htmlFor="wkey">
            کلید مالک (Worker Key)
          </label>
          <p className="mt-1 text-xs text-muted-foreground">
            در چت خصوصی ربات دستور <code>/workerkey</code> را بفرستید و خروجی را اینجا بگذارید.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              id="wkey"
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="worker key"
              className="flex-1 rounded-lg border border-border bg-card px-3 py-2 text-sm"
              dir="ltr"
            />
            <button
              type="button"
              disabled={!key.trim() || busy !== null}
              onClick={() => void run("status", { action: "status" }, "وضعیت خوانده شد")}
              className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {busy === "status" ? "..." : "ورود / بررسی وضعیت"}
            </button>
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}
        {message && !error && (
          <p className="mt-4 rounded-lg border border-border bg-card p-3 text-sm">{message}</p>
        )}

        {bots && <div className="mt-6 overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-right text-sm">
            <caption className="p-3 font-semibold">جدول اتصال ربات‌ها</caption>
            <thead><tr><th className="p-3">ربات</th><th className="p-3">اعتبار</th><th className="p-3">اتصال سایت</th><th className="p-3">آخرین دریافت</th><th className="p-3">تعداد تحویل</th></tr></thead>
            <tbody>{bots.map((bot) => <tr key={bot.id} className="border-t border-border"><td className="p-3" dir="ltr">@{bot.live_username || bot.username}</td><td className="p-3">{bot.error ? "خطا" : bot.live_username ? "معتبر" : "تنظیم نشده"}</td><td className="p-3">{bot.webhook?.connected ? "متصل" : "متصل نیست"}</td><td className="p-3">{bot.last_update_at ? new Date(bot.last_update_at).toLocaleString("fa-IR") : "ثبت نشده"}</td><td className="p-3">{bot.updates_count}</td></tr>)}</tbody>
          </table>
        </div>}

        {bots?.map((bot) => (
          <article key={bot.id} className="mt-6 rounded-xl border border-border p-5">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold">
                  {bot.label_fa} <span className="text-muted-foreground">/ {bot.label_en}</span>
                </h2>
                <p className="text-xs text-muted-foreground" dir="ltr">
                  @{bot.live_username || bot.username} · {bot.env_var}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs ${
                  bot.webhook?.connected
                    ? "bg-primary/15 text-primary"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {bot.webhook?.connected ? "وب‌هوک فعال" : "وب‌هوک ثبت نشده"}
              </span>
            </header>

            <dl className="mt-3 space-y-1 text-xs text-muted-foreground">
              <div>
                منبع توکن:{" "}
                {bot.token_source === "env"
                  ? "تنظیمات اولیه؛ توکن جدید این صفحه بر آن مقدم است"
                  : bot.token_source === "saved"
                    ? "ذخیره‌شده در سرور"
                    : "تنظیم نشده"}
              </div>
              <div dir="ltr" className="break-all">
                {bot.webhook_url}
              </div>
              {bot.webhook?.last_error && (
                <div className="text-destructive">آخرین خطای تلگرام: {bot.webhook.last_error}</div>
              )}
              {bot.error && <div className="text-destructive">{bot.error}</div>}
            </dl>

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <input
                type="password"
                dir="ltr"
                aria-label={`توکن جدید ${bot.label_fa}`}
                placeholder="توکن جدید از BotFather"
                value={tokens[bot.id] ?? ""}
                onChange={(e) => setTokens({ ...tokens, [bot.id]: e.target.value })}
                className="flex-1 rounded-lg border border-border bg-card px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={busy !== null || !(tokens[bot.id] ?? "").trim()}
                onClick={() =>
                  void run(
                    `save:${bot.id}`,
                    { action: "save", bot_id: bot.id, token: tokens[bot.id] },
                    "توکن ذخیره و وب‌هوک ثبت شد",
                  ).then(() => setTokens({ ...tokens, [bot.id]: "" }))
                }
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                {busy === `save:${bot.id}` ? "..." : "ذخیره + ثبت وب‌هوک"}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    `hook:${bot.id}`,
                    { action: "webhook", bot_id: bot.id },
                    "وب‌هوک دوباره ثبت شد",
                  )
                }
                className="rounded-lg border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50"
              >
                ثبت مجدد وب‌هوک
              </button>
              {bot.token_source === "saved" && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    void run(`clear:${bot.id}`, { action: "clear", bot_id: bot.id }, "توکن پاک شد")
                  }
                  className="rounded-lg border border-destructive/40 px-4 py-2 text-sm font-semibold text-destructive disabled:opacity-50"
                >
                  حذف توکن
                </button>
              )}
            </div>
          </article>
        ))}

        {bots && <PlayConsole workerKey={key.trim()} />}

        {bots && (
          <section className="mt-6 rounded-xl border border-border p-5 text-sm">
            <h2 className="font-semibold">فعال‌سازی برای گروه · Activate in a group</h2>
            <ol className="mt-2 list-decimal space-y-1 pe-5 text-muted-foreground">
              <li>ربات را به گروه اضافه کنید و ادمین کنید (حذف پیام + محدودکردن کاربر).</li>
              <li>
                در BotFather گزینه <code>Group Privacy</code> را خاموش کنید تا ربات دستورها را ببیند.
              </li>
              <li>در گروه یک پیام بفرستید تا گروه ثبت شود، سپس در فهرست پایین انتخابش کنید.</li>
              <li>با دکمه «تست اتصال» مطمئن شوید ربات در گروه پیام می‌فرستد.</li>
            </ol>
          </section>
        )}

        <p className="mt-8 text-xs text-muted-foreground">
          هر ربات وب‌هوک و سکرت جدا دارد، پس هندلرها هیچ‌وقت پیام همدیگر را پردازش نمی‌کنند.
        </p>
      </section>
    </main>
  );
}

type Group = { chat_id: number; title: string | null; username: string | null };
type PlayerSnapshot = {
  chat_id: number;
  status: string;
  volume: number;
  streamer_online: boolean;
  assistant_status: string;
  assistant_id: number | null;
  assistant_error: string | null;
  current: { id: number; title: string } | null;
  queue: Array<{ id: number; title: string; by: string | null }>;
};

async function playerApi(payload: Record<string, unknown>) {
  const res = await fetch("/api/public/player/console", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as {
    ok?: boolean;
    error?: string;
    groups?: Group[];
    state?: PlayerSnapshot;
  };
}

function PlayConsole({ workerKey }: { workerKey: string }) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [chatId, setChatId] = useState("");
  const [query, setQuery] = useState("");
  const [state, setState] = useState<PlayerSnapshot | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const call = async (label: string, payload: Record<string, unknown>, okText?: string) => {
    setBusy(label);
    setErr(null);
    setNote(null);
    const data = await playerApi({ worker_key: workerKey, chat_id: chatId, ...payload });
    setBusy(null);
    if (data.groups) {
      setGroups(data.groups);
      if (!chatId && data.groups[0]) setChatId(String(data.groups[0].chat_id));
    }
    if (data.state) setState(data.state);
    if (data.error) setErr(data.error);
    else if (okText) setNote(okText);
  };

  return (
    <section className="mt-6 rounded-xl border border-border p-5">
      <h2 className="font-semibold">
        پخش واقعی · <span className="text-muted-foreground">Live playback</span>
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        نام آهنگ یا لینک را بنویسید تا در صف ویس‌چت همان گروه بیفتد — دقیقاً مثل دستور
        <code> /play</code> در گروه. با اولین پخش، حساب دستیار خودکار به همان گروه دعوت و ادمین
        ویس‌چت می‌شود (ربات باید اجازه «دعوت کاربر» و «افزودن ادمین» داشته باشد).
      </p>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void call("groups", { action: "groups" })}
          className="rounded-lg border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50"
        >
          {busy === "groups" ? "..." : "بارگذاری گروه‌ها"}
        </button>
        {groups.length > 0 && (
          <select
            value={chatId}
            onChange={(e) => setChatId(e.target.value)}
            className="flex-1 rounded-lg border border-border bg-card px-3 py-2 text-sm"
          >
            {groups.map((g) => (
              <option key={g.chat_id} value={g.chat_id}>
                {g.title || g.username || g.chat_id}
              </option>
            ))}
          </select>
        )}
        <input
          value={chatId}
          onChange={(e) => setChatId(e.target.value)}
          placeholder="chat id (-100…)"
          dir="ltr"
          className="w-44 rounded-lg border border-border bg-card px-3 py-2 text-sm"
        />
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="نام آهنگ یا لینک یوتیوب"
          className="flex-1 rounded-lg border border-border bg-card px-3 py-2 text-sm"
        />
        <button
          type="button"
          disabled={busy !== null || !query.trim() || !chatId.trim()}
          onClick={() =>
            void call("play", { action: "play", query }, "به صف اضافه شد").then(() => setQuery(""))
          }
          className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {busy === "play" ? "..." : "▶️ پخش"}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {(
          [
            ["status", "بروزرسانی وضعیت"],
            ["pause", "⏸ مکث"],
            ["resume", "▶️ ادامه"],
            ["skip", "⏭ بعدی"],
            ["stop", "⏹ توقف"],
            ["ping", "تست اتصال"],
            ["assistant", "🎙 افزودن دستیار به ویس‌چت"],
          ] as const
        ).map(([action, label]) => (
          <button
            key={action}
            type="button"
            disabled={busy !== null || !chatId.trim()}
            onClick={() => void call(action, { action })}
            className="rounded-lg border border-border px-3 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {busy === action ? "..." : label}
          </button>
        ))}
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          صدا
          <input
            type="range"
            min={0}
            max={100}
            defaultValue={state?.volume ?? 60}
            onMouseUp={(e) =>
              void call("volume", { action: "volume", volume: Number(e.currentTarget.value) })
            }
            onTouchEnd={(e) =>
              void call("volume", { action: "volume", volume: Number(e.currentTarget.value) })
            }
          />
        </label>
      </div>

      {err && <p className="mt-3 text-sm text-destructive">{err}</p>}
      {note && !err && <p className="mt-3 text-sm">{note}</p>}

      {state && (
        <div className="mt-4 rounded-lg border border-border bg-card p-3 text-xs">
          <p>
            وضعیت: <b>{state.status}</b> · صدا {state.volume}٪ ·{" "}
            <span className={state.streamer_online ? "text-primary" : "text-destructive"}>
              {state.streamer_online ? "استریمر آنلاین" : "Streamer offline"}
            </span>
          </p>
          <p className="mt-1">
            دستیار ویس‌چت:{" "}
            <b>
              {state.assistant_status === "ready"
                ? "داخل گروه و ادمین ویس‌چت ✅"
                : state.assistant_status === "joined"
                  ? "داخل گروه است ولی ادمین نشد"
                  : state.assistant_status === "invited"
                    ? "دعوت ارسال شد — منتظر ورود…"
                    : state.assistant_status === "error"
                      ? "خطا در دعوت"
                      : "اضافه نشده"}
            </b>
          </p>
          {state.assistant_error && (
            <p className="mt-1 text-destructive">{state.assistant_error}</p>
          )}
          <p className="mt-1">در حال پخش: {state.current?.title ?? "—"}</p>
          {state.queue.length > 0 && (
            <ol className="mt-1 list-decimal pe-5 text-muted-foreground">
              {state.queue.map((t) => (
                <li key={t.id}>{t.title}</li>
              ))}
            </ol>
          )}
          {!state.streamer_online && (
            <p className="mt-2 text-muted-foreground">
              تا وقتی کارگر صوتی روی گوشی/سرور اجرا نشود، آهنگ به‌جای ویس‌چت به‌صورت فایل در گروه
              فرستاده می‌شود.
            </p>
          )}
        </div>
      )}
    </section>
  );
}