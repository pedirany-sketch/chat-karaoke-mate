import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { currentIdentity } from "@/lib/auth/api";

type TelegramWebApp = { initData: string; ready: () => void; expand: () => void };
type TelegramWindow = Window & { Telegram?: { WebApp?: TelegramWebApp } };

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "ورود مالک | پدی موزیک" }, { name: "description", content: "ورود امن مالک پنل پدی موزیک از طریق تلگرام." }] }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const [telegramReady, setTelegramReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("برای ورود مالک، این صفحه را از دکمه پنل در ربات پدی موزیک باز کنید.");

  useEffect(() => {
    const w = window as TelegramWindow;
    const activate = () => {
      const webApp = w.Telegram?.WebApp;
      if (!webApp) return;
      webApp.ready();
      webApp.expand();
      setTelegramReady(Boolean(webApp.initData));
    };
    activate();
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-web-app.js";
    script.async = true;
    script.onload = activate;
    document.head.appendChild(script);
    return () => { script.onload = null; };
  }, []);

  async function signIn() {
    const webApp = (window as TelegramWindow).Telegram?.WebApp;
    if (!webApp?.initData) {
      setMessage("این صفحه خارج از تلگرام باز شده است. از دکمه پنل داخل ربات @Pedimusic_bot استفاده کنید.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/public/auth/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({ initData: webApp.initData }),
      });
      if (!response.ok) {
        setMessage(response.status === 401
          ? "هویت تلگرام تأیید نشد. پنل را دوباره از داخل ربات باز کنید."
          : "ورود فعلاً انجام نشد. تنظیمات اتصال ربات را بررسی کنید.");
        return;
      }
      const result = await currentIdentity();
      if (result.identity?.role === "owner") {
        await navigate({ to: "/admin", replace: true });
      } else {
        setMessage("این حساب مجوز مالک پنل را ندارد.");
      }
    } catch {
      setMessage("ارتباط با سرویس ورود برقرار نشد. دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="mx-auto max-w-md space-y-5 px-5 py-14 text-center" dir="rtl">
    <div className="text-4xl">🎵</div>
    <h1 className="text-3xl font-bold">ورود به پنل پدی موزیک</h1>
    <p className="text-sm text-muted-foreground">ورود فقط با حساب تلگرام مالک و از طریق ربات رسمی انجام می‌شود؛ ایمیل و رمز عبور لازم نیست.</p>
    <button type="button" disabled={busy || !telegramReady} onClick={() => void signIn()} className="w-full rounded-lg bg-primary p-3 font-semibold text-primary-foreground disabled:opacity-50">
      {busy ? "در حال بررسی هویت تلگرام…" : "ورود امن با تلگرام"}
    </button>
    <p role="status" className="text-sm text-muted-foreground">{message}</p>
    {!telegramReady && <a href="https://t.me/Pedimusic_bot?start=panel" className="inline-block rounded-lg border border-border px-5 py-3 font-medium">باز کردن ربات @Pedimusic_bot</a>}
  </main>;
}
