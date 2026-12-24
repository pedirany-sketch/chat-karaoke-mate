import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ربات نگهبان تلگرام | مدیا پلیر و ضد اسپم" },
      {
        name: "description",
        content:
          "ربات مدیریت گروه تلگرام با موتور مدیا پلیر، سیستم ضد اسپم و ضد هجوم، پنل نقش‌محور و بازی هواپیمای آتاری.",
      },
      { property: "og:title", content: "ربات نگهبان تلگرام | مدیا پلیر و ضد اسپم" },
      {
        property: "og:description",
        content: "مدیریت کامل گروه: صف پخش، امنیت چندلایه، سطوح دسترسی و بازی گروهی.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const features = [
  {
    icon: "🎵",
    title: "موتور مدیا پلیر",
    body: "صف پخش پایدار، تکرار، شافل، کنترل صدا و اتصال به استریمر ویس‌چت از طریق API اختصاصی.",
  },
  {
    icon: "🛡",
    title: "امنیت چندلایه",
    body: "ضد اسپم، ضد فلاد، ضد لینک، ضد هجوم، کپچای ورود، فیلتر کلمات و سیستم اخطار خودکار.",
  },
  {
    icon: "🔒",
    title: "قفل‌های گروه",
    body: "قفل لینک، فوروارد، عکس، ویدیو، گیف، ویس، فایل، استیکر، منشن، هشتگ و ویرایش پیام.",
  },
  {
    icon: "👥",
    title: "سطوح دسترسی",
    body: "مالک ربات، مدیر گروه، ادمین ارشد، ادمین، ناظر و عضو — هر کدام پنل مخصوص خودشان.",
  },
];

const roles = [
  { name: "مالک ربات", access: "همه‌چیز + کلید استریمر و مدیریت مالکان" },
  { name: "مدیر گروه", access: "تمام تنظیمات گروه، امنیت، قفل‌ها، ادمین‌ها، پلیر" },
  { name: "ادمین ارشد", access: "مدیریت، امنیت، قفل‌ها، کنترل کامل پلیر" },
  { name: "ادمین", access: "اخطار، سکوت، اخراج، پاکسازی، کنترل پلیر" },
  { name: "عضو عادی", access: "فقط بازی هواپیمای آتاری و درخواست آهنگ" },
];

function Index() {
  return (
    <main className="min-h-screen bg-background text-foreground" dir="rtl">
      <section className="mx-auto max-w-4xl px-6 py-16 text-center">
        <span className="inline-block rounded-full border border-border px-4 py-1 text-xs text-muted-foreground">
          BotGuardian Pro
        </span>
        <h1 className="mt-6 text-4xl font-bold tracking-tight sm:text-5xl">
          ربات نگهبان گروه + مدیا پلیر
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-muted-foreground">
          مدیریت کامل گروه تلگرام با موتور پخش رسانه، دفاع چندلایه در برابر اسپم و هجوم، پنل نقش‌محور و
          بازی هواپیمای آتاری برای اعضا.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            to="/game"
            className="rounded-lg bg-primary px-6 py-3 font-semibold text-primary-foreground"
          >
            🛩 بازی هواپیمای آتاری
          </Link>
          <a
            href="https://t.me"
            className="rounded-lg border border-border px-6 py-3 font-semibold"
          >
            افزودن ربات به گروه
          </a>
        </div>
      </section>

      <section className="mx-auto grid max-w-4xl gap-4 px-6 pb-12 sm:grid-cols-2">
        {features.map((f) => (
          <article key={f.title} className="rounded-xl border border-border p-5">
            <div className="text-2xl">{f.icon}</div>
            <h2 className="mt-3 font-semibold">{f.title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{f.body}</p>
          </article>
        ))}
      </section>

      <section className="mx-auto max-w-4xl px-6 pb-20">
        <h2 className="mb-4 text-xl font-bold">سطوح دسترسی</h2>
        <div className="overflow-hidden rounded-xl border border-border">
          {roles.map((r, i) => (
            <div
              key={r.name}
              className={`flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between ${
                i ? "border-t border-border" : ""
              }`}
            >
              <span className="font-semibold">{r.name}</span>
              <span className="text-sm text-muted-foreground">{r.access}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}