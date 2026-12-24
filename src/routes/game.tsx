import { createFileRoute } from "@tanstack/react-router";
import { Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

type Session = {
  player: string;
  best: number;
  bestWave: number;
  top: Array<{ display_name: string | null; score: number }>;
};

export const Route = createFileRoute("/game")({
  head: () => ({
    meta: [
      { title: "پدی ریور | بازی رترو هواپیما روی رودخانه" },
      {
        name: "description",
        content:
          "بازی رترو هواپیمای جنگی از نمای بالا روی رودخانه: سوخت‌گیری، انفجار پل‌ها، زدن کشتی و هلیکوپتر و ثبت رکورد در گروه تلگرام.",
      },
      { property: "og:title", content: "پدی ریور | بازی رترو هواپیما روی رودخانه" },
      {
        property: "og:description",
        content: "پرواز روی رودخانه، سوخت محدود، پل‌های انفجاری و جدول رکورد گروه.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: GamePage,
});

const W = 360;
const H = 640;
const SEG = 16; // river slice height in world units

type Slice = { left: number; right: number; bridge: boolean; deco: Deco[] };
type Foe = {
  x: number;
  y: number;
  vx: number;
  w: number;
  h: number;
  kind: "ship" | "heli" | "jet" | "fuel" | "bridge";
  alive: boolean;
  t: number;
};
type Shot = { x: number; y: number; vy: number };
type Puff = { x: number; y: number; t: number; big: boolean };
type Spark = { x: number; y: number; vx: number; vy: number; t: number; life: number; c: string };
type Deco = { x: number; dy: number; k: number };

// ---------------------------------------------------------------- sound
// Tiny WebAudio chiptune engine — no assets, everything is synthesised.
function createSfx() {
  const Ctor =
    (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
      .AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  const ctx = new Ctor();
  const master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);

  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
  const nd = noiseBuffer.getChannelData(0);
  for (let i = 0; i < nd.length; i += 1) nd[i] = Math.random() * 2 - 1;

  const tone = (
    freq: number,
    dur: number,
    type: OscillatorType = "square",
    gain = 0.18,
    slide = 0,
  ) => {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  };

  const noise = (dur: number, gain = 0.35, freq = 900) => {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(freq, t);
    filter.frequency.exponentialRampToValueAtTime(120, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(master);
    src.start(t);
    src.stop(t + dur);
  };

  // continuous engine drone
  const engine = ctx.createOscillator();
  const engineGain = ctx.createGain();
  const engineFilter = ctx.createBiquadFilter();
  engine.type = "sawtooth";
  engine.frequency.value = 62;
  engineFilter.type = "lowpass";
  engineFilter.frequency.value = 320;
  engineGain.gain.value = 0.05;
  engine.connect(engineFilter).connect(engineGain).connect(master);
  engine.start();

  return {
    resume: () => void ctx.resume().catch(() => null),
    setMuted: (m: boolean) => {
      master.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.05);
    },
    engineSpeed: (v: number) => {
      engine.frequency.setTargetAtTime(52 + v * 7, ctx.currentTime, 0.2);
    },
    engineActive: (active: boolean) => {
      engineGain.gain.setTargetAtTime(active ? 0.05 : 0, ctx.currentTime, 0.08);
    },
    shot: () => tone(880, 0.06, "square", 0.07, -520),
    hit: () => noise(0.18, 0.28, 1400),
    boom: () => {
      noise(0.5, 0.45, 1800);
      tone(120, 0.35, "triangle", 0.2, -80);
    },
    fuel: () => {
      tone(520, 0.08, "sine", 0.14, 260);
      window.setTimeout(() => tone(780, 0.08, "sine", 0.12, 200), 70);
    },
    sector: () => {
      [523, 659, 784, 1046].forEach((f, i) =>
        window.setTimeout(() => tone(f, 0.12, "square", 0.12), i * 90),
      );
    },
    crash: () => {
      noise(0.9, 0.5, 2200);
      tone(220, 0.8, "sawtooth", 0.2, -180);
    },
    over: () => {
      [440, 349, 262, 196].forEach((f, i) =>
        window.setTimeout(() => tone(f, 0.28, "triangle", 0.18), i * 170),
      );
    },
    close: () => {
      try {
        engine.stop();
      } catch {
        /* already stopped */
      }
      void ctx.close().catch(() => null);
    },
  };
}
type Sfx = NonNullable<ReturnType<typeof createSfx>>;

function GamePage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "guest">("loading");
  const [hud, setHud] = useState({ score: 0, sector: 1, lives: 3, fuel: 100 });
  const [running, setRunning] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const token = useRef<string>("");
  const sfxRef = useRef<Sfx | null>(null);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);

  useEffect(() => {
    mutedRef.current = muted;
    sfxRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => () => sfxRef.current?.close(), []);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("t") ?? "";
    token.current = t;
    const tg = (
      window as unknown as {
        Telegram?: { WebApp?: { ready: () => void; expand: () => void } };
      }
    ).Telegram;
    tg?.WebApp?.ready();
    tg?.WebApp?.expand();
    if (!t) {
      setStatus("guest");
      return;
    }
    fetch(`/api/public/game/session?t=${encodeURIComponent(t)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("expired"))))
      .then((d: Session) => {
        setSession(d);
        setStatus("ready");
      })
      .catch(() => setStatus("guest"));
  }, []);

  const submit = useCallback(async (score: number, wave: number, kills: number) => {
    if (!token.current) {
      setSubmitted("حالت مهمان — امتیاز ثبت نشد · guest mode");
      return;
    }
    try {
      const res = await fetch("/api/public/game/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.current, score, wave, kills }),
      });
      const data = (await res.json()) as { rank?: number };
      setSubmitted(data.rank ? `ثبت شد — رتبه ${data.rank}` : "امتیاز ثبت شد");
    } catch {
      setSubmitted("ثبت امتیاز ناموفق بود");
    }
  }, []);

  useEffect(() => {
    if (!running) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    // ---------- world state ----------
    const rows = Math.ceil(H / SEG) + 3;
    const slices: Slice[] = [];
    let cursorCenter = W / 2;
    let cursorWidth = 190;
    let targetCenter = W / 2;
    let targetWidth = 190;
    let morph = 0;
    let sinceBridge = 0;

    const pushSlice = () => {
      if (morph <= 0) {
        // choose the next river shape: straight, narrowing, widening, drift
        morph = 14 + Math.floor(Math.random() * 22);
        targetWidth = 96 + Math.random() * 120;
        targetCenter = 90 + Math.random() * (W - 180);
      }
      morph -= 1;
      cursorWidth += (targetWidth - cursorWidth) * 0.08;
      cursorCenter += (targetCenter - cursorCenter) * 0.06;
      const half = cursorWidth / 2;
      sinceBridge += 1;
      const bridge = sinceBridge > 46 && Math.random() < 0.06;
      if (bridge) sinceBridge = 0;
      const left = Math.max(24, cursorCenter - half);
      const right = Math.min(W - 24, cursorCenter + half);
      const deco: Deco[] = [];
      if (!bridge) {
        if (Math.random() < 0.5 && left > 30)
          deco.push({ x: Math.random() * (left - 8), dy: Math.random() * SEG, k: Math.floor(Math.random() * 3) });
        if (Math.random() < 0.5 && right < W - 30)
          deco.push({
            x: right + 6 + Math.random() * Math.max(2, W - right - 12),
            dy: Math.random() * SEG,
            k: Math.floor(Math.random() * 3),
          });
      }
      slices.unshift({ left, right, bridge, deco });
      if (slices.length > rows) slices.pop();
      return slices[0]!;
    };
    for (let i = 0; i < rows; i += 1) pushSlice();

    const plane = { x: W / 2, y: H - 96, cool: 0, invuln: 100 };
    let shots: Shot[] = [];
    let foes: Foe[] = [];
    let puffs: Puff[] = [];
    let score = 0;
    let sector = 1;
    let lives = 3;
    let fuel = 100;
    let kills = 0;
    let frame = 0;
    let offset = 0; // sub-slice scroll offset
    let distance = 0;
    let speed = 2.2;
    let raf = 0;
    let alive = true;
    let freeze = 0;
    let shake = 0;
    let sparks: Spark[] = [];
    let bank = 0; // plane roll for banking animation
    const stars: Array<{ x: number; y: number; s: number }> = Array.from({ length: 26 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      s: 0.3 + Math.random() * 0.7,
    }));

    const sfx = sfxRef.current ?? createSfx();
    sfxRef.current = sfx;
    sfx?.resume();
    sfx?.setMuted(mutedRef.current);
    sfx?.engineActive(true);

    const sync = () => setHud({ score, sector, lives, fuel: Math.max(0, Math.round(fuel)) });

    // slice at screen y
    const sliceAt = (y: number) => {
      const idx = Math.floor((y + offset) / SEG);
      return slices[Math.max(0, Math.min(slices.length - 1, slices.length - 1 - idx))] ?? slices[0]!;
    };

    const spawnOnTop = (s: Slice) => {
      const span = s.right - s.left;
      if (s.bridge) {
        foes.push({
          x: (s.left + s.right) / 2,
          y: -SEG,
          vx: 0,
          w: span,
          h: 22,
          kind: "bridge",
          alive: true,
          t: 0,
        });
        return;
      }
      if (span < 80) return;
      const roll = Math.random();
      if (roll > 0.42) return;
      const kind: Foe["kind"] =
        roll < 0.1 ? "fuel" : roll < 0.2 ? "jet" : roll < 0.3 ? "heli" : "ship";
      const w = kind === "fuel" ? 20 : kind === "ship" ? 34 : 26;
      foes.push({
        x: s.left + 16 + Math.random() * Math.max(8, span - 32),
        y: -24,
        vx:
          kind === "heli"
            ? (Math.random() < 0.5 ? -1 : 1) * (0.9 + sector * 0.08)
            : kind === "jet"
              ? (Math.random() < 0.5 ? -1 : 1) * (2.2 + sector * 0.12)
              : kind === "ship"
                ? (Math.random() < 0.5 ? -1 : 1) * (0.5 + sector * 0.05)
                : 0,
        w,
        h: kind === "ship" ? 16 : 18,
        kind,
        alive: true,
        t: 0,
      });
    };

    const boom = (x: number, y: number, big = false) => {
      puffs.push({ x, y, t: 0, big });
      const n = big ? 16 : 8;
      for (let i = 0; i < n; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const sp = (big ? 2.4 : 1.4) * (0.4 + Math.random());
        sparks.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          t: 0,
          life: 16 + Math.random() * 16,
          c: Math.random() < 0.5 ? "#fde68a" : Math.random() < 0.5 ? "#fb923c" : "#f87171",
        });
      }
      if (big) {
        shake = Math.max(shake, 14);
        sfx?.boom();
      } else {
        sfx?.hit();
      }
    };

    const crash = () => {
      if (plane.invuln > 0 || freeze > 0) return;
      lives -= 1;
      boom(plane.x, plane.y, true);
      sfx?.crash();
      shake = 22;
      freeze = 45;
      plane.invuln = 120;
      sync();
      if (lives <= 0) {
        alive = false;
        setGameOver(true);
        setRunning(false);
        sfx?.over();
        void submit(score, sector, kills);
      }
    };

    // ---------- input ----------
    const keys = new Set<string>();
    let pointer: { x: number; y: number } | null = null;
    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.key);
      if ([" ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key))
        e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key);
    window.addEventListener("keydown", onKeyDown, { passive: false });
    window.addEventListener("keyup", onKeyUp);

    const toLocal = (cx: number, cy: number) => {
      const rect = canvas.getBoundingClientRect();
      return { x: ((cx - rect.left) / rect.width) * W, y: ((cy - rect.top) / rect.height) * H };
    };
    const onPointer = (e: PointerEvent) => {
      e.preventDefault();
      pointer = toLocal(e.clientX, e.clientY);
    };
    const clearPointer = () => {
      pointer = null;
    };
    canvas.addEventListener("pointerdown", onPointer);
    canvas.addEventListener("pointermove", onPointer);
    canvas.addEventListener("pointerup", clearPointer);
    canvas.addEventListener("pointercancel", clearPointer);

    // ---------- sprites ----------
    const drawPlayer = (x: number, y: number) => {
      ctx.save();
      ctx.translate(x + 3, y + 5);
      ctx.scale(1 - Math.abs(bank) * 0.28, 1);
      ctx.fillStyle = "rgba(2, 6, 23, 0.28)";
      ctx.fillRect(-16, -1, 32, 6);
      ctx.fillRect(-3, -16, 6, 30);
      ctx.restore();

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1 - Math.abs(bank) * 0.28, 1);
      ctx.fillStyle = bank < -0.2 ? "#bae6fd" : bank > 0.2 ? "#7dd3fc" : "#e2e8f0";
      ctx.fillRect(-16, -1, 32, 6); // main wing
      ctx.fillRect(-8, 10, 16, 4); // tail wing
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(-3, -16, 6, 30); // fuselage
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(-2, -10, 4, 6); // canopy
      ctx.fillStyle = "#f97316";
      ctx.fillRect(-2, 14, 4, 4 + (frame % 6 < 3 ? 3 : 0)); // exhaust
      ctx.restore();
    };

    const drawFoe = (f: Foe) => {
      ctx.save();
      ctx.translate(f.x, f.y);
      if (f.kind === "bridge") {
        ctx.fillStyle = "#7c3f16";
        ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
        ctx.fillStyle = "#a16207";
        for (let i = -f.w / 2 + 4; i < f.w / 2; i += 14) ctx.fillRect(i, -f.h / 2, 5, f.h);
        ctx.fillStyle = "#facc15";
        ctx.fillRect(-f.w / 2, -f.h / 2, f.w, 3);
        ctx.fillRect(-f.w / 2, f.h / 2 - 3, f.w, 3);
      } else if (f.kind === "fuel") {
        ctx.fillStyle = "#dc2626";
        ctx.fillRect(-10, -12, 20, 24);
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(-6, -6, 12, 12);
        ctx.fillStyle = "#dc2626";
        ctx.fillRect(-2, -4, 4, 8);
        ctx.fillRect(-5, -1, 10, 3);
      } else if (f.kind === "ship") {
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(-17, -6, 34, 12);
        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(-6, -10, 12, 8);
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(-2, -14, 4, 5);
      } else if (f.kind === "heli") {
        ctx.fillStyle = "#16a34a";
        ctx.fillRect(-8, -6, 16, 13);
        ctx.fillRect(6, -2, 9, 4);
        ctx.fillStyle = "#e2e8f0";
        const spin = frame % 8 < 4 ? 15 : 5;
        ctx.fillRect(-spin, -9, spin * 2, 3);
      } else {
        ctx.fillStyle = "#f59e0b";
        ctx.fillRect(-13, -2, 26, 5);
        ctx.fillStyle = "#b91c1c";
        ctx.fillRect(-3, -12, 6, 22);
        ctx.fillStyle = "#fde68a";
        ctx.fillRect(-2, 6, 4, 6);
      }
      ctx.restore();
    };

    const drawDeco = (d: Deco, y: number) => {
      const x = Math.round(d.x);
      const dy = Math.round(y + d.dy);
      if (d.k === 0) {
        ctx.fillStyle = "#78350f";
        ctx.fillRect(x - 1, dy + 2, 3, 8);
        ctx.fillStyle = "#14532d";
        ctx.fillRect(x - 5, dy - 5, 11, 9);
        ctx.fillStyle = "#22c55e";
        ctx.fillRect(x - 3, dy - 6, 7, 4);
      } else if (d.k === 1) {
        ctx.fillStyle = "#475569";
        ctx.fillRect(x - 4, dy - 2, 9, 6);
        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(x - 2, dy - 3, 5, 2);
      } else {
        ctx.fillStyle = "#fbbf24";
        ctx.fillRect(x - 5, dy - 2, 11, 8);
        ctx.fillStyle = "#9a3412";
        ctx.fillRect(x - 6, dy - 5, 13, 4);
        ctx.fillStyle = "#422006";
        ctx.fillRect(x - 1, dy + 2, 3, 4);
      }
    };

    // ---------- main loop ----------
    const loop = () => {
      if (!alive) return;
      frame += 1;
      speed = 2.2 + sector * 0.22;
      sfx?.engineSpeed(speed);

      if (freeze > 0) {
        freeze -= 1;
        if (freeze === 0) {
          plane.x = (sliceAt(plane.y).left + sliceAt(plane.y).right) / 2;
          plane.y = H - 96;
          fuel = Math.max(fuel, 55);
          shots = [];
          foes = foes.filter((f) => f.kind === "bridge");
          sync();
        }
      } else {
        // scroll world
        offset += speed;
        distance += speed;
        while (offset >= SEG) {
          offset -= SEG;
          const s = pushSlice();
          spawnOnTop(s);
        }
        for (const f of foes) {
          f.y += speed;
          f.t += 1;
          if (f.kind !== "bridge" && f.kind !== "fuel") {
            f.x += f.vx;
            const s = sliceAt(f.y);
            if (f.x < s.left + f.w / 2 || f.x > s.right - f.w / 2) f.vx *= -1;
            f.x = Math.max(s.left + f.w / 2, Math.min(s.right - f.w / 2, f.x));
          }
        }
        foes = foes.filter((f) => f.y < H + 40 && f.alive);

        // sector progression
        if (distance > sector * 4200) {
          sector += 1;
          score += 150;
          sfx?.sector();
          sync();
        }

        // fuel burn
        fuel -= 0.055 + sector * 0.004;
        if (fuel <= 0) {
          fuel = 0;
          crash();
        }
        if (frame % 20 === 0) sync();

        // ---------- input ----------
        let dx = 0;
        let dy = 0;
        if (keys.has("ArrowLeft") || keys.has("a")) dx -= 1;
        if (keys.has("ArrowRight") || keys.has("d")) dx += 1;
        if (keys.has("ArrowUp") || keys.has("w")) dy -= 1;
        if (keys.has("ArrowDown") || keys.has("s")) dy += 1;
        if (pointer) {
          plane.x += (pointer.x - plane.x) * 0.28;
          plane.y += (pointer.y - 30 - plane.y) * 0.22;
        }
        plane.x = Math.max(12, Math.min(W - 12, plane.x + dx * 4.6));
        plane.y = Math.max(70, Math.min(H - 34, plane.y + dy * 4.2));
        const desiredBank =
          dx !== 0 ? dx : pointer ? Math.max(-1, Math.min(1, (pointer.x - plane.x) / 28)) : 0;
        bank += (desiredBank - bank) * 0.18;
        if (plane.invuln > 0) plane.invuln -= 1;

        plane.cool -= 1;
        if (plane.cool <= 0) {
          shots.push({ x: plane.x, y: plane.y - 18, vy: -11 });
          plane.cool = 9;
          sfx?.shot();
        }
        shots = shots.filter((s) => (s.y += s.vy) > -20);

        // ---------- collisions ----------
        for (const s of shots) {
          for (const f of foes) {
            if (!f.alive) continue;
            if (Math.abs(s.x - f.x) < f.w / 2 + 2 && Math.abs(s.y - f.y) < f.h / 2 + 6) {
              s.y = -100;
              if (f.kind === "fuel") continue; // shooting a depot leaves it (no free points)
              f.alive = false;
              kills += 1;
              boom(f.x, f.y, f.kind === "bridge");
              score +=
                f.kind === "bridge" ? 500 : f.kind === "jet" ? 100 : f.kind === "heli" ? 60 : 30;
              if (f.kind === "bridge") {
                // clearing a bridge opens the next sector
                sector += 1;
                fuel = Math.min(100, fuel + 12);
              }
              sync();
            }
          }
        }
        foes = foes.filter((f) => f.alive);

        for (const f of foes) {
          const hit =
            Math.abs(f.x - plane.x) < f.w / 2 + 9 && Math.abs(f.y - plane.y) < f.h / 2 + 12;
          if (!hit) continue;
          if (f.kind === "fuel") {
            if (frame % 9 === 0) sfx?.fuel();
            fuel = Math.min(100, fuel + 0.9);
            score += 1;
            continue;
          }
          f.alive = false;
          boom(f.x, f.y, true);
          crash();
        }
        foes = foes.filter((f) => f.alive);

        // banks are lethal
        const ps = sliceAt(plane.y);
        if (plane.x < ps.left + 9 || plane.x > ps.right - 9) crash();
      }

      // ---------- draw ----------
      ctx.fillStyle = "#1f6b2f";
      ctx.fillRect(0, 0, W, H);
      // Land texture and tiny sunlit specks move at different speeds for depth.
      ctx.fillStyle = "#17552464";
      for (let y = -(Math.round(offset) % 18); y < H; y += 18) ctx.fillRect(0, y, W, 6);
      ctx.fillStyle = "rgba(253, 230, 138, 0.2)";
      for (const star of stars) {
        const y = (star.y + distance * star.s) % H;
        const s = sliceAt(y);
        if (star.x < s.left - 5 || star.x > s.right + 5) {
          ctx.fillRect(Math.round(star.x), Math.round(y), star.s > 0.7 ? 2 : 1, 2);
        }
      }

      for (let y = -SEG; y < H + SEG; y += SEG) {
        const s = sliceAt(y);
        ctx.fillStyle = "#0b3f78";
        ctx.fillRect(s.left, y, s.right - s.left, SEG + 1);
        ctx.fillStyle = "#0e4d94";
        ctx.fillRect(s.left, y, 4, SEG + 1);
        ctx.fillRect(s.right - 4, y, 4, SEG + 1);
      }
      ctx.fillStyle = "rgba(255,255,255,0.07)";
      for (let y = -(Math.round(distance * 0.7) % 26); y < H; y += 26) {
        const s = sliceAt(y);
        ctx.fillRect(s.left + 10, y, Math.max(0, s.right - s.left - 20), 2);
      }

      for (let y = -SEG; y < H + SEG; y += SEG) {
        for (const d of sliceAt(y).deco) drawDeco(d, y);
      }

      for (const f of foes) drawFoe(f);

      ctx.fillStyle = "#fde047";
      for (const s of shots) ctx.fillRect(s.x - 1.5, s.y, 3, 12);

      if (freeze === 0 && (plane.invuln <= 0 || frame % 8 < 4)) drawPlayer(plane.x, plane.y);

      puffs = puffs.filter((p) => p.t < 22);
      for (const p of puffs) {
        p.t += 1;
        const r = (p.big ? 8 : 4) + p.t * (p.big ? 2.4 : 1.5);
        ctx.fillStyle = p.t < 8 ? "#fef08a" : p.t < 15 ? "#fb923c" : "#7f1d1d";
        ctx.fillRect(p.x - r / 2, p.y - r / 2, r, r);
      }

      sparks = sparks.filter((p) => p.t < p.life);
      for (const p of sparks) {
        p.t += 1;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.035;
        ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
        ctx.fillStyle = p.c;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 3, 3);
      }
      ctx.globalAlpha = 1;

      // fuel gauge (retro bar at the bottom)
      const gw = W - 80;
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(40, H - 22, gw, 14);
      ctx.fillStyle = fuel < 25 && frame % 12 < 6 ? "#ef4444" : "#22c55e";
      ctx.fillRect(42, H - 20, ((gw - 4) * Math.max(0, fuel)) / 100, 10);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "9px monospace";
      ctx.fillText("E", 30, H - 11);
      ctx.fillText("F", W - 36, H - 11);

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      alive = false;
      sfx?.engineActive(false);
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("pointerdown", onPointer);
      canvas.removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("pointerup", clearPointer);
      canvas.removeEventListener("pointercancel", clearPointer);
    };
  }, [running, submit]);

  const start = () => {
    setHud({ score: 0, sector: 1, lives: 3, fuel: 100 });
    setGameOver(false);
    setSubmitted(null);
    setRunning(true);
  };

  return (
    <main className="min-h-screen bg-background text-foreground flex flex-col items-center gap-3 py-4 px-3">
      <header className="w-full max-w-sm text-center">
        <h1 className="text-xl font-bold tracking-widest">🛩 پدی ریور · PEDI RIVER</h1>
        <p className="text-xs text-muted-foreground">
          {status === "loading"
            ? "در حال بارگذاری…"
            : session
              ? `خلبان: ${session.player} · رکورد ${session.best}`
              : "حالت مهمان — برای ثبت رکورد از دکمه بازی داخل ربات وارد شو"}
        </p>
      </header>

      <section aria-label="وضعیت بازی" className="w-full max-w-sm space-y-2">
        <div
          dir="ltr"
          className="grid grid-cols-3 rounded-lg border border-border bg-card px-3 py-2 text-center font-mono text-[11px] tabular-nums text-card-foreground shadow-sm"
        >
          <span>SCORE {String(hud.score).padStart(6, "0")}</span>
          <span>SECTOR {String(hud.sector).padStart(2, "0")}</span>
          <span>FUEL {String(hud.fuel).padStart(3, "0")}%</span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-xs text-card-foreground">
            <span className="text-muted-foreground">جان</span>
            <span dir="ltr" className="font-mono tracking-wider text-destructive" aria-label={`${hud.lives} جان باقی مانده`}>
              {hud.lives > 0 ? "♥".repeat(hud.lives) : "—"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? "روشن کردن صدا" : "قطع صدا"}
            aria-pressed={muted}
            title={muted ? "روشن کردن صدا" : "قطع صدا"}
            className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-card-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {muted ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
            <span>{muted ? "صدا خاموش" : "صدا روشن"}</span>
          </button>
        </div>
      </section>

      <div className="relative w-full max-w-sm">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          className="w-full rounded-xl border border-border bg-secondary touch-none"
          style={{ aspectRatio: `${W}/${H}`, imageRendering: "pixelated" }}
        />
        {!running && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-background/85 px-6 text-center">
            {gameOver && (
              <>
                <p className="text-lg font-bold">پایان بازی · GAME OVER</p>
                <p className="text-sm">
                  امتیاز {hud.score} — بخش {hud.sector}
                </p>
                {submitted && <p className="text-xs text-muted-foreground">{submitted}</p>}
              </>
            )}
            <button
              onClick={start}
              className="rounded-lg bg-primary px-6 py-2 font-bold text-primary-foreground"
            >
              {gameOver ? "دوباره · RETRY" : "شروع · START"}
            </button>
            <p className="text-xs text-muted-foreground">
              انگشتت را بکش تا پرواز کنی؛ شلیک خودکار است. از روی مخزن‌های قرمز رد شو تا سوخت بگیری و
              پل‌ها را منفجر کن.
              <br />
              Drag to fly · auto-fire · fly over red depots to refuel · blow the bridges.
            </p>
          </div>
        )}
      </div>

      {session?.top?.length ? (
        <section className="w-full max-w-sm rounded-xl border border-border p-3">
          <h2 className="mb-2 text-sm font-bold">🏆 برترین‌های گروه</h2>
          <ol className="space-y-1 text-xs">
            {session.top.map((row, i) => (
              <li key={`${row.display_name}-${i}`} className="flex justify-between">
                <span>
                  {i + 1}. {row.display_name ?? "ناشناس"}
                </span>
                <span className="font-mono">{row.score}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </main>
  );
}