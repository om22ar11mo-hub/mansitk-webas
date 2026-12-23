// مترجم لغة الإشارة — نسخة ٢ (محلية بالكامل):
// MediaPipe Hand Landmarker بيشتغل جوه المتصفح، بيرسم شبكة على الإيد،
// وبيقرا شكل الصوابع وحركة الإيد. مفيش أي صورة بتطلع من جهاز الطالب
// ومفيش أي نداء لأي خدمة ذكاء اصطناعي خارجية.
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Camera, CameraOff, Copy, Eraser, Loader2, Play, SwitchCamera, Volume2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/sign")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "مترجم لغة الإشارة | منصتك" },
      { description: "حوّل إشارات إيدك لنص عربي والعكس — التحليل بيحصل على جهازك." },
      { property: "og:title", content: "مترجم لغة الإشارة | منصتك" },
      { property: "og:description", content: "كاميرا + تحليل محلي على الجهاز: إشارة → كلام، وكلام → إشارات." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SignPage,
});

type Pt = { x: number; y: number; z: number };

// أبجدية المنصة: كل شكل صوابع = حرف. الترتيب: إبهام، سبابة، وسطى، بنصر، خنصر.
const SHAPES: { code: string; letter: string; name: string }[] = [
  { code: "00000", letter: "أ", name: "قبضة مقفولة" },
  { code: "01111", letter: "ب", name: "كف مفتوح" },
  { code: "01000", letter: "ت", name: "سبابة مرفوعة" },
  { code: "01100", letter: "ث", name: "سبابة ووسطى" },
  { code: "01110", letter: "ج", name: "تلات صوابع" },
  { code: "01101", letter: "ح", name: "سبابة ووسطى وخنصر" },
  { code: "00100", letter: "د", name: "وسطى مرفوعة" },
  { code: "00110", letter: "ذ", name: "وسطى وبنصر" },
  { code: "01001", letter: "ر", name: "سبابة وخنصر" },
  { code: "01011", letter: "ز", name: "سبابة وبنصر وخنصر" },
  { code: "01010", letter: "س", name: "سبابة وبنصر" },
  { code: "10000", letter: "ش", name: "إبهام مرفوع" },
  { code: "10111", letter: "ص", name: "إبهام وكف مفتوح" },
  { code: "10100", letter: "ض", name: "إبهام وسبابة" },
  { code: "10110", letter: "ط", name: "إبهام وسبابة ووسطى" },
  { code: "11100", letter: "ظ", name: "إبهام وتلات صوابع" },
  { code: "11000", letter: "ع", name: "إبهام وسبابة ووسطى مقفولة" },
  { code: "11010", letter: "غ", name: "إبهام وسبابة وبنصر" },
  { code: "11111", letter: "ف", name: "الإيد كلها مفتوحة بالإبهام" },
  { code: "10010", letter: "ق", name: "إبهام ووسطى" },
  { code: "10001", letter: "ك", name: "إبهام وخنصر" },
  { code: "10101", letter: "ل", name: "إبهام وسبابة وخنصر" },
  { code: "11011", letter: "م", name: "إبهام وسبابة وبنصر وخنصر" },
  { code: "11101", letter: "ن", name: "إبهام وسبابة ووسطى وخنصر" },
  { code: "11110", letter: "ه", name: "إبهام وتلات صوابع متجاورة" },
  { code: "11001", letter: "و", name: "إبهام وسبابة وخنصر مقفول" },
  { code: "00111", letter: "ي", name: "تلات صوابع مقفولة" },
];

const BY_CODE = new Map(SHAPES.map((s) => [s.code, s]));
const BY_LETTER = new Map(SHAPES.map((s) => [s.letter, s]));

// إشارات حركية: حركة الإيد في اتجاه معين = كلمة كاملة.
const MOTIONS: { dir: "right" | "left" | "up" | "down"; word: string }[] = [
  { dir: "right", word: "تمام" },
  { dir: "left", word: "استنى" },
  { dir: "up", word: "شكرًا" },
  { dir: "down", word: "لأ" },
];

const HOLD_MS = 900; // ثبات الشكل المطلوب قبل ما الحرف يثبت
const AWAY_MS = 1100; // غياب الإيد اللي بيقفل الكلمة
const MOTION_WINDOW = 500; // نافذة قياس الحركة
const MOTION_MIN = 0.11; // أقل مسافة حركة (نسبة من عرض الكادر)

function codeOf(lm: Pt[]): string {
  const wrist = lm[0];
  const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  const ext = (tip: number, pip: number) => d(lm[tip], wrist) > d(lm[pip], wrist) * 1.08;
  const thumb = d(lm[4], wrist) > d(lm[2], wrist) * 1.15;
  return `${thumb ? 1 : 0}${ext(8, 6) ? 1 : 0}${ext(12, 10) ? 1 : 0}${ext(16, 14) ? 1 : 0}${ext(20, 18) ? 1 : 0}`;
}

// رسم توضيحي بسيط لشكل الإيد من الكود (مش صورة حقيقية)
function HandGlyph({ code, size = 96 }: { code: string; size?: number }) {
  const [thumb, i, m, r, p] = code.split("").map((c) => c === "1");
  const fingers = [
    { up: i, x: 34 },
    { up: m, x: 48 },
    { up: r, x: 62 },
    { up: p, x: 76 },
  ];
  return (
    <svg viewBox="0 0 110 120" width={size} height={size} className="shrink-0">
      <rect x="30" y="52" width="52" height="46" rx="16" fill="currentColor" opacity="0.18" />
      {fingers.map((f, k) => (
        <rect
          key={k}
          x={f.x - 6}
          y={f.up ? 16 : 44}
          width="12"
          height={f.up ? 44 : 16}
          rx="6"
          fill="currentColor"
          opacity={f.up ? 0.85 : 0.4}
        />
      ))}
      <rect
        x={thumb ? 10 : 26}
        y={thumb ? 46 : 60}
        width="22"
        height="12"
        rx="6"
        transform={thumb ? "rotate(-35 21 52)" : "rotate(25 37 66)"}
        fill="currentColor"
        opacity={thumb ? 0.85 : 0.4}
      />
      <rect x="34" y="92" width="44" height="14" rx="7" fill="currentColor" opacity="0.25" />
    </svg>
  );
}

function SignPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<any>(null);
  const rafRef = useRef<number>(0);
  const lastVideoTimeRef = useRef(-1);
  const holdRef = useRef<{ code: string; since: number; fired: boolean }>({ code: "", since: 0, fired: false });
  const awayRef = useRef(0);
  const trailRef = useRef<{ t: number; x: number; y: number }[]>([]);
  const wordRef = useRef("");
  const busyRef = useRef(false);

  const [tab, setTab] = useState<"camera" | "speak">("camera");
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [camOn, setCamOn] = useState(false);
  const [loadingModel, setLoadingModel] = useState(false);
  const [handSeen, setHandSeen] = useState(false);
  const [live, setLive] = useState<{ letter: string; name: string } | null>(null);
  const [progress, setProgress] = useState(0);
  const [word, setWord] = useState("");
  const [text, setText] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [speakText, setSpeakText] = useState("");
  const [playing, setPlaying] = useState(-1);
  const [engineIssue, setEngineIssue] = useState(false);
  const errCountRef = useRef(0);

  const speak = useCallback((s: string) => {
    if (!s.trim()) return;
    try {
      const u = new SpeechSynthesisUtterance(s);
      u.lang = "ar-EG";
      u.rate = 0.9;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch {
      /* المتصفح مش بيدعم */
    }
  }, []);

  function commitWord(w: string) {
    const clean = w.trim();
    if (!clean) return;
    setText((prev) => (prev ? `${prev} ${clean}` : clean));
    setLog((prev) => [clean, ...prev].slice(0, 10));
    wordRef.current = "";
    setWord("");
    speak(clean);
  }

  const detectLoop = useCallback(() => {
    const v = videoRef.current;
    const canvas = canvasRef.current;
    const lm = landmarkerRef.current;
    if (!v || !canvas || !lm) {
      rafRef.current = requestAnimationFrame(detectLoop);
      return;
    }
    if (v.readyState >= 2 && v.currentTime !== lastVideoTimeRef.current) {
      lastVideoTimeRef.current = v.currentTime;
      try {
        const res = lm.detectForVideo(v, performance.now());
        const ctx = canvas.getContext("2d");
        const W = canvas.width;
        const H = canvas.height;
        if (ctx) ctx.clearRect(0, 0, W, H);
        const hands = res?.landmarks ?? [];
        (window as any).__sign = { frames: ((window as any).__sign?.frames || 0) + 1, hands: hands.length, t: v.currentTime, rs: v.readyState };
        if (hands.length > 0) {
          const pts: Pt[] = hands[0];
          setHandSeen(true);
          awayRef.current = 0;
          if (ctx) {
            // شبكة الإيد: خطوط بين النقط
            const CONN = [
              [0, 1], [1, 2], [2, 3], [3, 4],
              [0, 5], [5, 6], [6, 7], [7, 8],
              [5, 9], [9, 10], [10, 11], [11, 12],
              [9, 13], [13, 14], [14, 15], [15, 16],
              [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
            ];
            ctx.strokeStyle = "rgba(52,211,153,0.95)";
            ctx.lineWidth = Math.max(2, W / 220);
            ctx.beginPath();
            for (const [a, b] of CONN) {
              ctx.moveTo(pts[a].x * W, pts[a].y * H);
              ctx.lineTo(pts[b].x * W, pts[b].y * H);
            }
            ctx.stroke();
            ctx.fillStyle = "rgba(250,204,21,0.95)";
            for (const p of pts) {
              ctx.beginPath();
              ctx.arc(p.x * W, p.y * H, Math.max(2.5, W / 160), 0, Math.PI * 2);
              ctx.fill();
            }
          }
          const code = codeOf(pts);
          const shape = BY_CODE.get(code);
          setLive(shape ? { letter: shape.letter, name: shape.name } : null);

          // حركة الإيد: نسجّل مسار المعصم ونشوف الاتجاه
          const now = performance.now();
          const wrist = pts[0];
          trailRef.current.push({ t: now, x: wrist.x, y: wrist.y });
          trailRef.current = trailRef.current.filter((p) => now - p.t < MOTION_WINDOW);
          const first = trailRef.current[0];
          if (first && now - first.t > MOTION_WINDOW * 0.7) {
            const dx = wrist.x - first.x;
            const dy = wrist.y - first.y;
            if (Math.hypot(dx, dy) > MOTION_MIN) {
              const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
              const motion = MOTIONS.find((m) => m.dir === dir);
              if (motion) {
                setLog((prev) => [motion.word, ...prev].slice(0, 10));
                setText((prev) => (prev ? `${prev} ${motion.word}` : motion.word));
                speak(motion.word);
                trailRef.current = [];
                holdRef.current = { code: "", since: 0, fired: false };
                setProgress(0);
                return;
              }
            }
          }

          // ثبات الشكل = حرف
          const h = holdRef.current;
          if (shape) {
            if (h.code !== code) {
              holdRef.current = { code, since: now, fired: false };
              setProgress(0);
            } else if (!h.fired) {
              const held = now - h.since;
              setProgress(Math.min(1, held / HOLD_MS));
              if (held >= HOLD_MS) {
                holdRef.current = { code, since: now, fired: true };
                wordRef.current += shape.letter;
                setWord(wordRef.current);
                setProgress(1);
              }
            }
          } else {
            setProgress(0);
          }
        } else {
          setHandSeen(false);
          setLive(null);
          setProgress(0);
          holdRef.current = { code: "", since: 0, fired: false };
          trailRef.current = [];
          const now = performance.now();
          if (!awayRef.current) awayRef.current = now;
          if (now - awayRef.current > AWAY_MS && wordRef.current) commitWord(wordRef.current);
        }
      } catch (e) {
        (window as any).__signErr = String(e).slice(0, 160);
        // لو التحليل بيرمي أخطاء (متصفح من غير WebGL مثلاً) بنقولها للطالب بدل ما يفضل مستني
        errCountRef.current += 1;
        if (errCountRef.current === 12) setEngineIssue(true);
      }
    }
    rafRef.current = requestAnimationFrame(detectLoop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speak]);

  async function ensureModel() {
    if (landmarkerRef.current) return true;
    setLoadingModel(true);
    try {
      // الرابط بيتحسب في وقت التشغيل عشان الـbundler ميحاولش يضمّه
      const bundleUrl = ["/mediapipe", "vision_bundle.mjs"].join("/");
      const vision: any = await import(/* @vite-ignore */ bundleUrl);
      const fileset = await vision.FilesetResolver.forVisionTasks("/mediapipe/wasm");
      const opts = {
        runningMode: "VIDEO" as const,
        numHands: 1,
        minHandDetectionConfidence: 0.4,
        minHandPresenceConfidence: 0.4,
        minTrackingConfidence: 0.4,
      };
      // المعالج (CPU) أضمن من GPU: بيشتغل على أي موبايل وأي متصفح
      landmarkerRef.current = await vision.HandLandmarker.createFromOptions(fileset, {
        ...opts,
        baseOptions: { modelAssetPath: "/mediapipe/hand_landmarker.task", delegate: "CPU" },
      });
      return true;
    } catch (e) {
      toast.error("تعذّر تحميل محرّك تحليل الإيد — تأكد إن النت شغال وجرّب تاني");
      return false;
    } finally {
      setLoadingModel(false);
    }
  }

  async function startCam(nextFacing: "user" | "environment" = facing) {
    if (!(await ensureModel())) return;
    stopCam(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        await v.play().catch(() => undefined);
        const canvas = canvasRef.current;
        if (canvas) {
          canvas.width = v.videoWidth || 640;
          canvas.height = v.videoHeight || 480;
        }
      }
      setCamOn(true);
      setFacing(nextFacing);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(detectLoop);
    } catch {
      toast.error("مش قادر أفتح الكاميرا — اسمح للموقع بالكاميرا من إعدادات المتصفح");
    }
  }

  function stopCam(clearState = true) {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamOn(false);
    if (clearState) {
      setHandSeen(false);
      setLive(null);
      setProgress(0);
    }
  }

  useEffect(() => () => stopCam(false), []);

  async function flip() {
    await startCam(facing === "user" ? "environment" : "user");
  }

  // الاتجاه العكسي: كلام → إشارات مرقّمة
  const tokens = Array.from(speakText.replace(/\s+/g, " ").trim());
  const signCards = tokens.map((ch) => {
    if (ch === " ") return { ch, shape: null as null | { code: string; letter: string }, gap: true };
    const shape = BY_LETTER.get(ch) ?? null;
    return { ch, shape: shape ? { code: shape.code, letter: shape.letter } : null, gap: false };
  });
  const signCount = signCards.filter((c) => c.shape).length;

  async function copy() {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("اتنسخ");
    } catch {
      toast.error("تعذّر النسخ");
    }
  }

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-2xl px-4 pb-8">
        <div className="mb-3 rounded-2xl bg-card p-4 shadow-card">
          <p className="font-extrabold">🤟 مترجم لغة الإشارة</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            التحليل بيحصل <b>على جهازك</b> — الكاميرا بتتقري هنا ومفيش أي صورة بتطلع من الموبايل.
          </p>
        </div>

        <div className="mb-3 flex gap-2">
          <button
            type="button"
            onClick={() => setTab("camera")}
            className={`min-h-11 flex-1 rounded-xl text-sm font-bold ${tab === "camera" ? "bg-primary text-primary-foreground" : "bg-card"}`}
          >
            إشارة → كلام
          </button>
          <button
            type="button"
            onClick={() => setTab("speak")}
            className={`min-h-11 flex-1 rounded-xl text-sm font-bold ${tab === "speak" ? "bg-primary text-primary-foreground" : "bg-card"}`}
          >
            كلام → إشارة
          </button>
        </div>

        {tab === "camera" ? (
          <>
            <div className="mb-3 flex gap-2">
              <Button onClick={() => (camOn ? stopCam() : void startCam())} className="min-h-11 flex-1" variant={camOn ? "destructive" : "default"}>
                {loadingModel ? <Loader2 className="size-4 animate-spin" /> : camOn ? <CameraOff className="size-4" /> : <Camera className="size-4" />}
                {camOn ? "اقفل الكاميرا" : "شغّل الكاميرا"}
              </Button>
              <Button onClick={() => void flip()} disabled={!camOn} className="min-h-11" variant="secondary">
                <SwitchCamera className="size-4" /> اقلب
              </Button>
            </div>

            <div className="relative mb-2 overflow-hidden rounded-2xl bg-black">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`aspect-[4/3] w-full object-cover ${facing === "user" ? "scale-x-[-1]" : ""}`}
              />
              <canvas ref={canvasRef} className={`pointer-events-none absolute inset-0 h-full w-full ${facing === "user" ? "scale-x-[-1]" : ""}`} />
              {!camOn && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-white/80">
                  <Camera className="size-8" />
                  <p>الكاميرا مقفولة</p>
                </div>
              )}
              {engineIssue && (
                <div className="absolute inset-x-2 top-2 rounded-xl bg-destructive/90 px-2.5 py-1.5 text-[11px] font-bold text-white">
                  المتصفح ده مش قادر يشغّل تحليل الإيد — جرّب Chrome أو حدّث المتصفح
                </div>
              )}
              <div className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white">
                {handSeen ? (live ? `إيد ظاهرة · ${live.letter}` : "إيد ظاهرة — شكل مش معروف") : "مفيش إيد في الكادر"}
              </div>
            </div>

            <div className="mb-3 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-success transition-[width] duration-100" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>

            <div className="mb-2 rounded-2xl bg-card p-3 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-muted-foreground">الكلمة اللي بتتكوّن</p>
                <p className="text-xs text-muted-foreground">{live ? live.name : "ثبّت شكل إيدك ثانية"}</p>
              </div>
              <p dir="rtl" className="min-h-10 break-words text-2xl font-extrabold tracking-widest">
                {word || <span className="text-sm font-normal text-muted-foreground">—</span>}
              </p>
              <p className="mb-1 mt-2 text-xs font-bold text-muted-foreground">الجملة</p>
              <div dir="rtl" className="min-h-20 whitespace-pre-wrap break-words rounded-xl bg-muted/40 p-3 text-lg font-bold leading-relaxed">
                {text || <span className="text-sm font-normal text-muted-foreground">لسه مفيش كلام…</span>}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => speak(text)} className="min-h-9">
                  <Volume2 className="size-4" /> اسمعه
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void copy()} className="min-h-9">
                  <Copy className="size-4" /> انسخ
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setText("");
                    setWord("");
                    setLog([]);
                    wordRef.current = "";
                  }}
                  className="min-h-9"
                >
                  <Eraser className="size-4" /> امسح
                </Button>
              </div>
            </div>

            {log.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-1.5 text-xs">
                {log.map((w, i) => (
                  <span key={`${w}-${i}`} className="rounded-full bg-card px-2.5 py-1 font-bold shadow-card">
                    {w}
                  </span>
                ))}
              </div>
            )}

            <details className="rounded-2xl bg-card p-3 text-xs shadow-card">
              <summary className="cursor-pointer font-bold">الأشكال والحركات المعروفة ({SHAPES.length} حرف + {MOTIONS.length} حركة)</summary>
              <div className="mt-2 grid grid-cols-3 gap-2 min-[390px]:grid-cols-4">
                {SHAPES.map((s) => (
                  <div key={s.code} className="flex flex-col items-center gap-1 rounded-xl bg-muted/30 p-1.5 text-primary">
                    <HandGlyph code={s.code} size={54} />
                    <span className="text-sm font-extrabold">{s.letter}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 font-bold text-muted-foreground">حركات الإيد:</p>
              <ul className="mt-1 space-y-0.5">
                {MOTIONS.map((m) => (
                  <li key={m.dir}>
                    {m.dir === "right" ? "لليمين" : m.dir === "left" ? "للشمال" : m.dir === "up" ? "لفوق" : "لتحت"} → <b>{m.word}</b>
                  </li>
                ))}
              </ul>
            </details>
          </>
        ) : (
          <>
            <div className="mb-2 rounded-2xl bg-card p-3 shadow-card">
              <p className="mb-1 text-xs font-bold text-muted-foreground">اكتب اللي عايز تقوله</p>
              <textarea
                value={speakText}
                onChange={(e) => setSpeakText(e.target.value)}
                dir="rtl"
                rows={3}
                placeholder="مثال: أنا عايز الكتاب"
                className="w-full resize-none rounded-xl bg-muted/40 p-3 text-lg font-bold outline-none"
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-primary/15 px-2.5 py-1 text-xs font-bold text-primary">
                  كلامك ده {signCount} حركة
                </span>
                <Button
                  size="sm"
                  className="min-h-9"
                  disabled={signCount === 0}
                  onClick={() => {
                    let i = -1;
                    setPlaying(0);
                    const step = () => {
                      i += 1;
                      const next = signCards.findIndex((c, idx) => idx >= i && c.shape);
                      if (next < 0) {
                        setPlaying(-1);
                        return;
                      }
                      i = next;
                      setPlaying(next);
                      speak(signCards[next].ch);
                      setTimeout(step, 1100);
                    };
                    step();
                  }}
                >
                  <Play className="size-4" /> وريني الإشارات
                </Button>
                <Button size="sm" variant="outline" className="min-h-9" onClick={() => speak(speakText)}>
                  <Volume2 className="size-4" /> اسمع الكلام
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 min-[390px]:grid-cols-3">
              {signCards.map((c, i) =>
                c.gap ? (
                  <div key={i} className="col-span-full h-1" />
                ) : (
                  <div
                    key={i}
                    className={`flex flex-col items-center gap-1 rounded-2xl p-2 shadow-card ${playing === i ? "bg-primary/20 ring-2 ring-primary" : "bg-card"}`}
                  >
                    <span className="text-[11px] font-bold text-muted-foreground">{i + 1}</span>
                    {c.shape ? (
                      <>
                        <HandGlyph code={c.shape.code} size={72} />
                        <span className="text-lg font-extrabold">{c.shape.letter}</span>
                      </>
                    ) : (
                      <span className="py-6 text-sm font-bold text-destructive">مش في الأبجدية</span>
                    )}
                  </div>
                ),
              )}
            </div>
          </>
        )}

        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
          مهم: دي <b>أبجدية المنصة</b> — كل شكل صوابع متعارف عليه بين المستخدم واللي قدامه، مش بديل رسمي عن لغة الإشارة المصرية.
          عشان نبقى مطابقين للغة الإشارة الحقيقية محتاجين مراجعة من مختص/أصم.
        </p>
      </div>
    </AppShell>
  );
}
