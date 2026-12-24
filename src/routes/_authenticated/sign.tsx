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
import { classify, type FingerprintSet } from "@/lib/sign-knn";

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

// أبجدية المنصة (١٥ شكل). الفروق كلها في الصوابع الأربعة بس،
// لأن قراءة الإبهام أقل ثباتًا. أي شكل مش في الجدول = «مش متأكد».
const SHAPES: { code: string; letter: string; name: string }[] = [
  { code: "0000", letter: "أ", name: "قبضة مقفولة" },
  { code: "1111", letter: "ب", name: "كف مفتوح" },
  { code: "1000", letter: "ت", name: "سبابة" },
  { code: "1100", letter: "ث", name: "سبابة ووسطى" },
  { code: "1110", letter: "ج", name: "تلات صوابع" },
  { code: "0100", letter: "د", name: "وسطى" },
  { code: "0110", letter: "ذ", name: "وسطى وبنصر" },
  { code: "0011", letter: "ر", name: "بنصر وخنصر" },
  { code: "1001", letter: "ز", name: "سبابة وخنصر" },
  { code: "1011", letter: "س", name: "سبابة وبنصر وخنصر" },
  { code: "0001", letter: "ص", name: "خنصر" },
  { code: "0111", letter: "ق", name: "وسطى وبنصر وخنصر" },
  { code: "1101", letter: "ش", name: "سبابة ووسطى وخنصر" },
  { code: "1010", letter: "ن", name: "سبابة وبنصر" },
  { code: "0101", letter: "ه", name: "وسطى وخنصر" },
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

// الصوابع الأربعة بس (الإبهام مش بيدخل) — الفرق بين الحروف هنا
function codeOf(lm: Pt[]): string {
  const wrist = lm[0];
  const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  const ext = (tip: number, pip: number) => d(lm[tip], wrist) > d(lm[pip], wrist) * 1.08;
  return `${ext(8, 6) ? 1 : 0}${ext(12, 10) ? 1 : 0}${ext(16, 14) ? 1 : 0}${ext(20, 18) ? 1 : 0}`;
}

// رسمة إيد: خطوط رفيعة، الصوابع المفرودة كبسولات والمقفولة نقط المفاصل،
// وشريط نقط تحت الرسمة بيوضح نمط الصوابع بالظبط عشان مفيش شكلين يتلخبطوا.
function HandGlyph({ code, size = 96 }: { code: string; size?: number }) {
  const X = [52, 70, 88, 104];
  const LEN = [46, 54, 48, 36];
  const up = code.split("").map((c) => c === "1");
  const baseY = 112;
  const palmBottom = baseY + 40;
  const st = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  return (
    <svg viewBox="0 0 150 190" width={size} height={Math.round(size * 1.27)} className="shrink-0 text-primary">
      {/* الإبهام */}
      <rect x="14" y="114" width="34" height="18" rx="9" transform="rotate(-24 46 123)" {...st} />
      {/* الكف */}
      <path
        d={`M42 ${baseY - 6} L108 ${baseY - 6} C114 ${baseY - 6} 116 ${baseY - 2} 116 ${baseY + 4} L116 ${palmBottom - 16} C116 ${palmBottom - 2} 106 ${palmBottom + 6} 92 ${palmBottom + 6} L64 ${palmBottom + 6} C50 ${palmBottom + 6} 40 ${palmBottom - 2} 40 ${palmBottom - 16} L40 ${baseY + 4} C40 ${baseY - 2} 42 ${baseY - 6} 42 ${baseY - 6} Z`}
        {...st}
      />
      {/* الصوابع */}
      {X.map((x, k) =>
        up[k] ? (
          <g key={k}>
            <path
              d={`M${x - 7} ${baseY - 2} L${x - 7} ${baseY - 8 - LEN[k] + 7} A7 7 0 0 1 ${x + 7} ${baseY - 8 - LEN[k] + 7} L${x + 7} ${baseY - 2}`}
              {...st}
            />
            <line
              x1={x - 6}
              y1={baseY - 8 - LEN[k] + 7 + LEN[k] * 0.45}
              x2={x + 6}
              y2={baseY - 8 - LEN[k] + 7 + LEN[k] * 0.45}
              stroke="currentColor"
              strokeOpacity="0.3"
              strokeWidth="1.6"
            />
            <line x1={x - 3.5} y1={baseY - 8 - LEN[k] + 9} x2={x + 3.5} y2={baseY - 8 - LEN[k] + 9} stroke="currentColor" strokeOpacity="0.55" strokeWidth="2.2" />
          </g>
        ) : (
          <circle key={k} cx={x} cy={baseY - 2} r="6.5" fill="currentColor" fillOpacity="0.45" stroke="currentColor" strokeWidth="2.4" />
        ),
      )}
      {/* الرسغ */}
      <path d={`M54 ${palmBottom + 6} L54 ${palmBottom + 18}`} {...st} />
      <path d={`M98 ${palmBottom + 6} L98 ${palmBottom + 18}`} {...st} />
    </svg>
  );
}

// صورة الحرف الحقيقية لو موجودة، وإلا الرسمة اليدوية
function LetterVisual({ letter, file, size }: { letter: string; file?: string; size: number }) {
  if (file) {
    return (
      <img
        src={`/sign/${file}`}
        alt={`إشارة حرف ${letter}`}
        width={size}
        height={size}
        loading="lazy"
        className="rounded-xl bg-white object-contain"
        style={{ width: size, height: size }}
      />
    );
  }
  const shape = BY_LETTER.get(letter);
  if (!shape) return <span className="py-6 text-[11px] text-muted-foreground">—</span>;
  return <HandGlyph code={shape.code} size={size} />;
}

// شريط نمط الصوابع: نقطة مليانة = صباع مفرود
function FingerStrip({ code }: { code: string }) {
  return (
    <div className="flex items-center justify-center gap-1">
      {code.split("").map((c, k) => (
        <span
          key={k}
          className={`block size-1.5 rounded-full ${c === "1" ? "bg-primary" : "bg-muted-foreground/30"}`}
        />
      ))}
    </div>
  );
}

function SignPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<any>(null);
  const rafRef = useRef<number>(0);
  const lastVideoTimeRef = useRef(-1);
  const targetRef = useRef<Pt[] | null>(null);
  const smoothRef = useRef<Pt[] | null>(null);
  const lastSeenAtRef = useRef(0);
  const offRef = useRef<HTMLCanvasElement | null>(null);
  const busyDetectRef = useRef(false);
  const drawRafRef = useRef(0);
  const lastDetectRef = useRef(0);
  const lastLiveRef = useRef("");
  const lastProgressRef = useRef(-1);
  const lastSeenRef = useRef<boolean | null>(null);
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
  const [fp, setFp] = useState<FingerprintSet | null>(null);
  const fpRef = useRef<FingerprintSet | null>(null);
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

  // رسم الهيكل على canvas
  const drawSkeleton = (ctx: CanvasRenderingContext2D, pts: Pt[], W: number, H: number) => {
    const CONN = [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [0, 5], [5, 6], [6, 7], [7, 8],
      [5, 9], [9, 10], [10, 11], [11, 12],
      [9, 13], [13, 14], [14, 15], [15, 16],
      [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
    ];
    ctx.strokeStyle = "rgba(52,211,153,0.95)";
    ctx.lineWidth = Math.max(2, W / 220);
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (const [a, b] of CONN) {
      ctx.moveTo(pts[a].x * W, pts[a].y * H);
      ctx.lineTo(pts[b].x * W, pts[b].y * H);
    }
    ctx.stroke();
    ctx.fillStyle = "rgba(250,204,21,0.95)";
    const r = Math.max(2.5, W / 160);
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(p.x * W, p.y * H, r, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // حلقة الرسم: ٦٠ فريم/ثانية، بتنعّم الحركة بين قراءات الموديل — عشان مفيش تقطيع
  const drawLoop = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      const target = targetRef.current;
      const fresh = performance.now() - lastSeenAtRef.current < 450;
      if (fresh && target) {
        const prev = smoothRef.current;
        smoothRef.current =
          prev && prev.length === target.length
            ? prev.map((p, i) => ({
                x: p.x + (target[i].x - p.x) * 0.45,
                y: p.y + (target[i].y - p.y) * 0.45,
                z: target[i].z,
              }))
            : target.map((p) => ({ ...p }));
        drawSkeleton(ctx, smoothRef.current, W, H);
      } else if (smoothRef.current) {
        smoothRef.current = null;
      }
    }
    drawRafRef.current = requestAnimationFrame(drawLoop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // حلقة التحليل: أسرع ما يمكن على صورة ٣٢٠×٢٤٠ (أخف ٤ مرات من ٦٤٠×٤٨٠)
  const detectLoop = useCallback(() => {
    const v = videoRef.current;
    const lm = landmarkerRef.current;
    if (!v || !lm) {
      rafRef.current = requestAnimationFrame(detectLoop);
      return;
    }
    if (v.readyState >= 2 && v.currentTime !== lastVideoTimeRef.current && !busyDetectRef.current) {
      lastVideoTimeRef.current = v.currentTime;
      busyDetectRef.current = true;
      const now = performance.now();
      try {
        const off = offRef.current ?? (offRef.current = document.createElement("canvas"));
        if (off.width !== 320) {
          off.width = 320;
          off.height = 240;
        }
        const octx = off.getContext("2d");
        if (octx) octx.drawImage(v, 0, 0, 320, 240);
        const res = lm.detectForVideo(off, now);
        const hands = res?.landmarks ?? [];
        (window as any).__sign = { frames: ((window as any).__sign?.frames || 0) + 1, hands: hands.length };

        if (hands.length > 0) {
          const pts: Pt[] = hands[0];
          targetRef.current = pts;
          lastSeenAtRef.current = performance.now();
          if (lastSeenRef.current !== true) {
            lastSeenRef.current = true;
            setHandSeen(true);
          }
          awayRef.current = 0;

          // التصنيف: بصمات حقيقية (k-NN) لو متاحة، وإلا الأشكال اليدوية
          let code = "?";
          let shape: { letter: string; name: string } | null = null;
          const fpSet = fpRef.current;
          if (fpSet) {
            const match = classify(
              pts.map((p) => [p.x, p.y]),
              fpSet,
            );
            if (match) {
              shape = { letter: match.letter, name: `ثقة ${match.confidence}%` };
              code = `fp:${match.letter}`;
            }
          } else {
            const c = codeOf(pts);
            const sh = BY_CODE.get(c);
            if (sh) shape = { letter: sh.letter, name: sh.name };
            code = c;
          }
          const liveKey = shape ? shape.letter : "?";
          if (lastLiveRef.current !== liveKey) {
            lastLiveRef.current = liveKey;
            setLive(shape ? { letter: shape.letter, name: shape.name } : null);
          }

          // حركة الإيد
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
                busyDetectRef.current = false;
                rafRef.current = requestAnimationFrame(detectLoop);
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
              const p5 = Math.round(Math.min(1, held / HOLD_MS) * 20) / 20;
              if (p5 !== lastProgressRef.current) {
                lastProgressRef.current = p5;
                setProgress(p5);
              }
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
          // الإيد مش في الكادر — بنستنى شوية قبل ما نقفل الكلمة
          const nowAway = performance.now();
          if (nowAway - lastSeenAtRef.current > 450 && lastSeenRef.current !== false) {
            lastSeenRef.current = false;
            setHandSeen(false);
            setLive(null);
            setProgress(0);
          }
          holdRef.current = { code: "", since: 0, fired: false };
          trailRef.current = [];
          if (!awayRef.current) awayRef.current = nowAway;
          if (nowAway - awayRef.current > AWAY_MS && wordRef.current) commitWord(wordRef.current);
        }
      } catch (e) {
        (window as any).__signErr = String(e).slice(0, 160);
        errCountRef.current += 1;
        if (errCountRef.current === 12) setEngineIssue(true);
      }
      busyDetectRef.current = false;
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
      cancelAnimationFrame(drawRafRef.current);
      rafRef.current = requestAnimationFrame(detectLoop);
      drawRafRef.current = requestAnimationFrame(drawLoop);
    } catch {
      toast.error("مش قادر أفتح الكاميرا — اسمح للموقع بالكاميرا من إعدادات المتصفح");
    }
  }

  function stopCam(clearState = true) {
    cancelAnimationFrame(rafRef.current);
    cancelAnimationFrame(drawRafRef.current);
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

  // بصمات الإيد الحقيقية (٢١ نقطة لكل حرف) — لو موجودة بنقارن بيها، ولو لأ بنرجع للأشكال
  useEffect(() => {
    let alive = true;
    fetch("/sign-landmarks.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: FingerprintSet | null) => {
        if (!alive || !data?.letters?.length) return;
        fpRef.current = data;
        setFp(data);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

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

  function letterFile(letter: string): string | undefined {
    return fp?.letters?.find((l) => l.letter === letter)?.file;
  }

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
                {handSeen ? (live ? `إيد ظاهرة · ${live.letter}` : "إيد ظاهرة — مش متأكد") : "مفيش إيد في الكادر"}
              </div>
            </div>

            <div className="mb-3 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-success transition-[width] duration-100" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>

            <div className="mb-2 rounded-2xl bg-card p-3 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-muted-foreground">الكلمة اللي بتتكوّن</p>
                <p className="text-xs text-muted-foreground">
                  {live ? live.name : handSeen ? "الشكل ده مش في المجموعة — مش متأكد" : "ثبّت شكل إيدك ثانية"}
                </p>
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
                {(fp?.letters?.length ? fp.letters.map((l) => ({ letter: l.letter, file: l.file })) : SHAPES.map((x) => ({ letter: x.letter, file: undefined as string | undefined }))).map(
                  (item) => (
                    <div key={item.letter} className="flex flex-col items-center gap-1 rounded-xl bg-muted/30 p-1.5 text-primary">
                      <LetterVisual letter={item.letter} file={item.file} size={62} />
                      <span className="text-sm font-extrabold">{item.letter}</span>
                    </div>
                  ),
                )}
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

            <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">
              المنصة بتدعم {SHAPES.length} حرف دلوقتي ({SHAPES.map((x) => x.letter).join(" ")}). أي حرف تاني بيظهر رمادي —
              مش بنخمّن.
            </p>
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
                        <LetterVisual letter={c.shape.letter} file={letterFile(c.shape.letter)} size={88} />
                        <span className="text-lg font-extrabold">{c.shape.letter}</span>
                      </>
                    ) : (
                      <span className="py-6 text-center text-[11px] font-bold text-muted-foreground">
                        {c.ch} — مش في المجموعة
                      </span>
                    )}
                  </div>
                ),
              )}
            </div>
          </>
        )}

        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
          {fp?.source ? (
            <>
              صور الحروف من مجموعة <b>{fp.source}</b> — ترخيص {fp.license || "CC BY-SA 4.0"}، والاستخدام بشرط ذكر المصدر.
              <br />
            </>
          ) : null}
          مهم: دي <b>أبجدية المنصة</b> — كل شكل صوابع متعارف عليه بين المستخدم واللي قدامه، مش بديل رسمي عن لغة الإشارة المصرية.
          عشان نبقى مطابقين للغة الإشارة الحقيقية محتاجين مراجعة من مختص/أصم.
        </p>
      </div>
    </AppShell>
  );
}
