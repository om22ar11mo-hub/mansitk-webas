// مترجم لغة الإشارة — نسخة ٢ (محلية بالكامل):
// MediaPipe Hand Landmarker بيشتغل جوه المتصفح، بيرسم شبكة على الإيد،
// وبيقرا شكل الصوابع وحركة الإيد. مفيش أي صورة بتطلع من جهاز الطالب
// ومفيش أي نداء لأي خدمة ذكاء اصطناعي خارجية.
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Camera, CameraOff, Copy, Eraser, Loader2, Play, ScanLine, SwitchCamera, Volume2 } from "lucide-react";
import { classify, normalizeHand, type FingerprintSet } from "@/lib/sign-knn";
import {
  addLocalWord,
  addPersonal,
  clearPersonal,
  countByLetter,
  loadLocalWords,
  loadPersonal,
  markLocalWordUploaded,
  type LocalWord,
  type PersonalProto,
} from "@/lib/sign-personal";
import { supabase } from "@/integrations/supabase/client";
import { buildSequence, loadWordClassifier, WordTracker, wordIsConfident, wordMeta, type WordHit } from "@/lib/sign-dtw";
import { HandSmoother, jitterScore, type Pt3 } from "@/lib/one-euro";
import { suggestWord, type Suggestion } from "@/lib/word-suggest";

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

// معايير إيد المستخدم اللي بتتحفظ بعد التسجيل
type HandProfile = { palmSize: number; angleDeg: number; jitter: number; at: string };
type WordSign = { word: string; file: string | null };
type WordSignSet = { source?: string; license?: string; words: WordSign[] };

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
const SRC_W = 128;
const SRC_H = 96;
const DETECT_FAST_MS = 16; // ~٦٠ تحليل/ثانية لما الجهاز يستحمل
const DETECT_SLOW_MS = 33; // ~٣٠ لما التحليل نفسه يبقى تقيل
const DETECT_SLOW_AT_MS = 26; // متوسط تكلفة التحليل اللي يخلّينا نرجع لـ٣٠
const CALIB_MS = 5000; // مدة تسجيل الحرف الواحد
// الحروف الأكثر استخدامًا والأقل لبس — معايرة شخصية في دقيقة
const CALIB_LETTERS = ["ا", "ب", "س", "ش", "م", "ن", "ل", "و"];
// «أضف إشارة»: ٥ تسجيلات × ٥ ثواني، ومقبول بس لو الإيد اتعرّف عليها في ٨٠٪ من الفريمات
const ADD_TAKES = 5;
const ADD_TAKE_MS = 5000;
const ADD_MIN_HAND_RATIO = 0.8;
// مسار التسجيل: ٢٫٥ ثانية × فريم كل ١٢٠ مللي ≈ ٢٠ فريم
const RECORD_MS = 2500;
const RECORD_STEP_MS = 150;
const HAND_PROFILE_KEY = "mansitk-sign-hand";

// صورة الحرف الحقيقية من مجموعة الأبجدية
function LetterVisual({ letter, file, size }: { letter: string; file?: string; size: number }) {
  const [failed, setFailed] = useState(false);
  if (!file || failed) {
    // لو الصورة ما حمّلتش: الحرف نفسه بشكل نضيف بدل نص بديل مقطوع
    return (
      <span
        className="flex items-center justify-center rounded-xl bg-white font-bold"
        style={{ width: size, height: size, fontSize: Math.max(14, Math.round(size * 0.5)), color: "#0f172a" }}
        aria-label={`إشارة حرف ${letter}`}
      >
        {letter}
      </span>
    );
  }
  return (
    <img
      src={`/sign/${file}`}
      alt={`إشارة حرف ${letter}`}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="rounded-xl bg-white object-contain"
      style={{ width: size, height: size }}
    />
  );
}

// ملفات صور الحروف المحلية (الترتيب أبجدي)
const LETTER_FILES: Record<string, string> = {
  "ا": "01-alef.png", "ب": "02-beh.png", "ت": "03-teh.png", "ث": "04-theh.png", "ج": "05-jeem.png",
  "ح": "06-hah.png", "خ": "07-khah.png", "د": "08-dal.png", "ذ": "09-thal.png", "ر": "10-reh.png",
  "ز": "11-zain.png", "س": "12-seen.png", "ش": "13-sheen.png", "ص": "14-sad.png", "ض": "15-dad.png",
  "ط": "16-tah.png", "ظ": "17-zah.png", "ع": "18-ain.png", "غ": "19-ghain.png", "ف": "20-feh.png",
  "ق": "21-qaf.png", "ك": "22-kaf.png", "ل": "23-lam.png", "م": "24-meem.png", "ن": "25-noon.png",
  "ه": "26-heh.png", "و": "27-waw.png", "ي": "28-yeh.png",
};

// مثلثات الشبكة: كف + صوابع — بترسم شكل شبكة ألواح شمسية على الإيد
const MESH: [number, number, number][] = [
  // الكف (مروحة من المعصم)
  [0, 1, 5],
  [0, 5, 9],
  [0, 9, 13],
  [0, 13, 17],
  // الإبهام
  [1, 2, 3],
  [1, 3, 4],
  // السبابة
  [5, 6, 7],
  [5, 7, 8],
  // الوسطى
  [9, 10, 11],
  [9, 11, 12],
  // البنصر
  [13, 14, 15],
  [13, 15, 16],
  // الخنصر
  [17, 18, 19],
  [17, 19, 20],
  // وصلات بين أصول الصوابع
  [5, 9, 6],
  [9, 13, 10],
  [13, 17, 14],
];

// إشارة كلمة كاملة: لو الصورة موجودة بنعرضها، ولو لسه ما وصلتش بنعرض الكلمة بشكل نضيف
function WordVisual({ word, file, size }: { word: string; file?: string | null; size: number }) {
  const [failed, setFailed] = useState(false);
  if (file && !failed) {
    return (
      <img
        src={`/sign-words/${file}`}
        alt={`إشارة كلمة ${word}`}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="rounded-xl bg-white object-contain"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="flex items-center justify-center rounded-xl bg-white px-2 font-extrabold"
      style={{ minWidth: size, minHeight: size * 0.62, fontSize: Math.max(16, Math.round(size * 0.26)), color: "#0f172a" }}
      aria-label={`إشارة كلمة ${word}`}
    >
      {word}
    </span>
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
  const smootherRef = useRef<HandSmoother>(new HandSmoother());
  const lastDetectAtRef = useRef(0);
  const detectCostRef = useRef(0);
  const detectIntervalRef = useRef(DETECT_FAST_MS);
  const calibRef = useRef<{ until: number; frames: number; ok: number; samples: Pt3[][] } | null>(null);
  const calibLetterRef = useRef(0);
  const personalRef = useRef<PersonalProto[]>([]);
  const wordTrackerRef = useRef<WordTracker | null>(null);
  const wordGuessRef = useRef(false);
  const lastWordTryRef = useRef(0);
  const handProfileRef = useRef<HandProfile | null>(null);
  const rateTickRef = useRef(0);
  const rateWinRef = useRef({ t: 0, frames: 0 });
  // الرسم بياخد آخر فريم خام على طول (من غير تنعيم) + توقّع سرعة بسيط
  const rawRef = useRef<{ pts: Pt[]; t: number; prev: Pt[] | null; prevT: number } | null>(null);
  const drawPosRef = useRef<Pt[] | null>(null);
  const [meshMode, setMeshMode] = useState<"cloud" | "mesh" | "skeleton">("skeleton");
  const meshModeRef = useRef<"cloud" | "mesh" | "skeleton">("skeleton");
  const maskOkRef = useRef(false);
  const noMaskFramesRef = useRef(0);
  // سحابة النقط: بتتبني من ماسك الإيد مرة كل قراءة، وبتترسم كل فريم
  const cloudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cloudImgRef = useRef<ImageData | null>(null);
  const dotSpriteRef = useRef<HTMLCanvasElement[] | null>(null);
  const cloudDirtyRef = useRef(false);
  const srcCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const visionRef = useRef<any>(null);
  const filesetRef = useRef<any>(null);
  const lastDrawAtRef = useRef(0);
  const usedCanvasRef = useRef(false);
  const inputProbeRef = useRef<{ v: number[]; c: number[] }>({ v: [], c: [] });
  const probeSkipRef = useRef(0);
  const inputModeRef = useRef<"video" | "canvas" | null>(
    (() => {
      try {
        const m = localStorage.getItem("mansitk-sign-input");
        return m === "video" || m === "canvas" ? m : null;
      } catch {
        return null;
      }
    })(),
  );
  const drawWinRef = useRef({ t: 0, frames: 0 });

  // الـWeb Worker: كشف الإيد برّه الـmain thread (OffscreenCanvas) مع رجوع تلقائي للمسار القديم
  const workerRef = useRef<Worker | null>(null);
  const workerModeRef = useRef(false);
  const workerErrRef = useRef(0);
  const workerSeqRef = useRef(0);
  const workerPendingRef = useRef<{
    id: number;
    done: (m: { landmarks: any[] }) => void;
    fail: (e: Error) => void;
  } | null>(null);
  const schedRef = useRef<() => void>(() => {});
  const frameNoRef = useRef(0);
  const cloudRef = useRef<{
    xs: Float32Array;
    ys: Float32Array;
    as: Float32Array;
    n: number;
    segs: Float32Array;
    t: number;
  } | null>(null);

  const [tab, setTab] = useState<"camera" | "speak">("camera");
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [camOn, setCamOn] = useState(false);
  const [loadingModel, setLoadingModel] = useState(false);
  const [benchMsg, setBenchMsg] = useState("");
  const [handSeen, setHandSeen] = useState(false);
  const [live, setLive] = useState<{ letter: string; name: string } | null>(null);
  const [progress, setProgress] = useState(0);
  const [word, setWord] = useState("");
  const [text, setText] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [speakText, setSpeakText] = useState("");
  const [playing, setPlaying] = useState(-1);
  const [engineIssue, setEngineIssue] = useState(false);
  const engineIssueRef = useRef(false);
  const [fp, setFp] = useState<FingerprintSet | null>(null);
  const fpRef = useRef<FingerprintSet | null>(null);
  const errCountRef = useRef(0);
  const [rate, setRate] = useState({ fps: 0, interval: DETECT_FAST_MS });
  const [detectMs, setDetectMs] = useState(0);
  const [drawFps, setDrawFps] = useState(0);
  const [delegate, setDelegate] = useState<"GPU" | "CPU" | "">("");
  const delegateRef = useRef<"GPU" | "CPU" | "">("");
  const autoDowngradedRef = useRef(false);
  const framesCountRef = useRef(0);
  // توقيت واحد تصاعدي لكل نداءات الموديل (حي + تحليل تسجيل) — MediaPipe بيرفض أي رجوع لورا
  const tsRef = useRef(1000);
  const slowStreakRef = useRef(0);
  const gpuSlowStreakRef = useRef(0);
  const [simd, setSimd] = useState(false);
  const [lightMode, setLightMode] = useState(false);
  // مسار التسجيل: بنسجّل فريمات من غير تحليل، وبعدين بنحلّلهم براحتنا.
  // ده المسار المضمون على أي موبايل — مش مربوط بأي فحص سرعة.
  const recFramesRef = useRef<HTMLCanvasElement[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const recBusyRef = useRef(false);
  const [recState, setRecState] = useState<{
    phase: "idle" | "recording" | "analyzing" | "done";
    captured: number;
    analyzed: number;
    total: number;
    word: { ar: string; confidence: number } | null;
    letter: string | null;
    note: string;
  }>({ phase: "idle", captured: 0, analyzed: 0, total: 0, word: null, letter: null, note: "" });
  const addRecRef = useRef<{
    word: string;
    take: number;
    until: number;
    frames: number;
    okFrames: number;
    pts: { x: number; y: number }[][];
  } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addWordText, setAddWordText] = useState("");
  const [addProg, setAddProg] = useState<{ running: boolean; take: number; left: number; word: string }>({
    running: false,
    take: 0,
    left: 0,
    word: "",
  });
  const [localWords, setLocalWords] = useState<LocalWord[]>([]);
  const [approvedWords, setApprovedWords] = useState<string[]>([]);
  const addedClassesRef = useRef<{ word: string; sequences: number[][][] }[]>([]);
  const [addedWords, setAddedWords] = useState<string[]>([]);
  const lightModeRef = useRef(false);
  const detectMsRef = useRef(0);
  const drawMsRef = useRef(0);
  const [calib, setCalib] = useState<{ state: "idle" | "running" | "done"; remaining: number; ok: boolean }>({
    state: "idle",
    remaining: 0,
    ok: false,
  });
  const [handProfile, setHandProfile] = useState<HandProfile | null>(null);
  const [personalCounts, setPersonalCounts] = useState<Record<string, number>>({});
  const [wordGuess, setWordGuess] = useState<WordHit | null>(null);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [wordSigns, setWordSigns] = useState<WordSignSet | null>(null);
  // ظ وط شكلهم واحد في الـlandmarks: بنسأل المستخدم يختار بدل ما نخمّن
  const [pendingLetter, setPendingLetter] = useState<string | null>(null);
  const wordSignsRef = useRef<WordSignSet | null>(null);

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
    // لو الكلمة شكلها قريب من كلمة معروفة، بنعرض الاقتراح جنب اللي اتكتب
    setSuggestion(suggestWord(clean, (wordSignsRef.current?.words ?? []).map((x) => x.word)));
  }

  // استبدال آخر كلمة مكتوبة بالاقتراح
  function applySuggestion() {
    if (!suggestion) return;
    const { typed, best } = suggestion;
    setText((prev) => {
      const idx = prev.lastIndexOf(typed);
      if (idx < 0) return prev;
      return `${prev.slice(0, idx)}${best}${prev.slice(idx + typed.length)}`;
    });
    setLog((prev) => [best, ...prev].slice(0, 10));
    setSuggestion(null);
  }

  // اختيار الحرف لما الشكل يبقى مشترك بين ظ وط
  function pickPending(letter: string) {
    wordRef.current += letter;
    setWord(wordRef.current);
    setPendingLetter(null);
  }

  function startCalibration() {
    if (!camOn) {
      toast.error("شغّل الكاميرا الأول");
      return;
    }
    smootherRef.current.reset();
    calibLetterRef.current = 0;
    calibRef.current = { until: performance.now() + CALIB_MS, frames: 0, ok: 0, samples: [] };
    setCalib({ state: "running", remaining: CALIB_MS, ok: false });
    toast.message(`سجّل حرف «${CALIB_LETTERS[0]}» — ٥ ثواني`);
  }

  // سحابة نقط: شبكة ٤٠×٤٠ نقطة جوه شكل الإيد (كف + صوابع)، والعمق من أقرب ٣ نقاط.
  // الموديل اللي عندنا مش بيرجّع ماسك، فبنبني الشكل من هندسة الـ٢١ نقطة نفسها.
  const buildCloud = (pts: Pt[], t: number, wantPoints = true, wantContour = true) => {
    const prev = cloudRef.current;
    if (!wantPoints && !wantContour && prev) {
      cloudRef.current = { ...prev, t };
      return;
    }
    const G = 56;
    const xs = new Float32Array(G * G);
    const ys = new Float32Array(G * G);
    const as = new Float32Array(G * G);
    let zmin = Infinity;
    let zmax = -Infinity;
    for (const p of pts) {
      const z = p.z ?? 0;
      if (z < zmin) zmin = z;
      if (z > zmax) zmax = z;
    }
    const zr = Math.max(1e-6, zmax - zmin);

    const polys: [number, number][][] = [];
    polys.push([0, 1, 5, 9, 13, 17].map((i) => [pts[i].x, pts[i].y] as [number, number]));
    for (const chain of [
      [1, 2, 3, 4],
      [5, 6, 7, 8],
      [9, 10, 11, 12],
      [13, 14, 15, 16],
      [17, 18, 19, 20],
    ]) {
      const A = pts[chain[0]];
      const B = pts[chain[1]];
      const w = Math.max(0.012, Math.hypot(B.x - A.x, B.y - A.y) * 0.45);
      for (let k = 0; k < chain.length - 1; k += 1) {
        const a = pts[chain[k]];
        const b = pts[chain[k + 1]];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1e-6;
        const nx = (-dy / len) * w;
        const ny = (dx / len) * w;
        polys.push([
          [a.x + nx, a.y + ny],
          [b.x + nx, b.y + ny],
          [b.x - nx, b.y - ny],
          [a.x - nx, a.y - ny],
        ]);
      }
    }

    const inside = (px: number, py: number) => {
      for (const poly of polys) {
        let hit = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i][0];
          const yi = poly[i][1];
          const xj = poly[j][0];
          const yj = poly[j][1];
          if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
        }
        if (hit) return true;
      }
      return false;
    };

    // خريطة إشغال: بنمر على كل مضلع جوه الـbbox بتاعه بس (أرخص بكتير من فحص كل خلية)
    const grid = new Uint8Array(G * G);
    const insidePoly = (poly: [number, number][], px: number, py: number) => {
      let hit = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0];
        const yi = poly[i][1];
        const xj = poly[j][0];
        const yj = poly[j][1];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    };
    for (const poly of polys) {
      let minX = 1;
      let minY = 1;
      let maxX = 0;
      let maxY = 0;
      for (const [x, y] of poly) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      const gx0 = Math.max(0, Math.floor(minX * G) - 1);
      const gx1 = Math.min(G - 1, Math.ceil(maxX * G) + 1);
      const gy0 = Math.max(0, Math.floor(minY * G) - 1);
      const gy1 = Math.min(G - 1, Math.ceil(maxY * G) + 1);
      for (let gy = gy0; gy <= gy1; gy += 1) {
        const v = (gy + 0.5) / G;
        for (let gx = gx0; gx <= gx1; gx += 1) {
          const u = (gx + 0.5) / G;
          if (grid[gy * G + gx]) continue;
          if (insidePoly(poly, u, v)) grid[gy * G + gx] = 1;
        }
      }
    }
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= G || y >= G ? 0 : grid[y * G + x]);
    const segsArr: number[] = [];
    const px = (i: number) => (i + 0.5) / G;
    for (let y = -1; wantContour && y < G; y += 1) {
      for (let x = -1; x < G; x += 1) {
        const a = at(x, y);
        const b = at(x + 1, y);
        const c = at(x + 1, y + 1);
        const d = at(x, y + 1);
        const idx = a * 8 + b * 4 + c * 2 + d;
        if (idx === 0 || idx === 15) continue;
        const top: [number, number] = [(px(x) + px(x + 1)) / 2, px(y)];
        const bottom: [number, number] = [(px(x) + px(x + 1)) / 2, px(y + 1)];
        const left: [number, number] = [px(x), (px(y) + px(y + 1)) / 2];
        const right: [number, number] = [px(x + 1), (px(y) + px(y + 1)) / 2];
        const push = (p: [number, number], q: [number, number]) => segsArr.push(p[0], p[1], q[0], q[1]);
        switch (idx) {
          case 1: case 14: push(left, bottom); break;
          case 2: case 13: push(bottom, right); break;
          case 3: case 12: push(left, right); break;
          case 4: case 11: push(top, right); break;
          case 6: case 9: push(top, bottom); break;
          case 7: case 8: push(left, top); break;
          case 5: push(left, top); push(bottom, right); break;
          case 10: push(top, right); push(left, bottom); break;
          default: break;
        }
      }
    }

    if (!wantPoints && prev) {
      cloudRef.current = {
        xs: prev.xs,
        ys: prev.ys,
        as: prev.as,
        n: prev.n,
        segs: wantContour ? new Float32Array(segsArr) : prev.segs,
        t,
      };
      return;
    }
    let n = 0;
    for (let gy = 0; gy < G; gy += 1) {
      const v = (gy + 0.5) / G;
      for (let gx = 0; gx < G; gx += 1) {
        const u = (gx + 0.5) / G;
        if (!grid[gy * G + gx]) continue;
        let b1 = Infinity, b2 = Infinity, b3 = Infinity, i1 = -1, i2 = -1, i3 = -1;
        for (let i = 0; i < pts.length; i += 1) {
          const dx = pts[i].x - u;
          const dy = pts[i].y - v;
          const d2 = dx * dx + dy * dy;
          if (d2 < b1) {
            b3 = b2; i3 = i2; b2 = b1; i2 = i1; b1 = d2; i1 = i;
          } else if (d2 < b2) {
            b3 = b2; i3 = i2; b2 = d2; i2 = i;
          } else if (d2 < b3) {
            b3 = d2; i3 = i;
          }
        }
        let wsum = 0;
        let zsum = 0;
        for (const [idx, d2] of [
          [i1, b1],
          [i2, b2],
          [i3, b3],
        ] as [number, number][]) {
          if (idx < 0) continue;
          const w = 1 / Math.max(1e-6, Math.sqrt(d2));
          wsum += w;
          zsum += w * (pts[idx].z ?? 0);
        }
        const zn = wsum > 0 ? (zsum / wsum - zmin) / zr : 0.5;
        xs[n] = u;
        ys[n] = v;
        as[n] = Math.max(0.5, Math.min(0.95, 0.85 - zn * 0.3));
        n += 1;
      }
    }
    cloudRef.current = {
      xs,
      ys,
      as,
      n,
      segs: wantContour ? new Float32Array(segsArr) : (prev?.segs ?? new Float32Array(0)),
      t,
    };
    cloudDirtyRef.current = true;
  };

  const drawCloud = (
    ctx: CanvasRenderingContext2D,
    cloud: { xs: Float32Array; ys: Float32Array; as: Float32Array; n: number; segs: Float32Array },
    pts: Pt[],
    W: number,
    H: number,
  ) => {
    const CONN = [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [0, 5], [5, 6], [6, 7], [7, 8],
      [5, 9], [9, 10], [10, 11], [11, 12],
      [9, 13], [13, 14], [14, 15], [15, 16],
      [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
    ];
    ctx.strokeStyle = "rgba(140,225,255,0.28)";
    ctx.lineWidth = Math.max(1, W / 460);
    ctx.beginPath();
    for (const [a, b] of CONN) {
      ctx.moveTo(pts[a].x * W, pts[a].y * H);
      ctx.lineTo(pts[b].x * W, pts[b].y * H);
    }
    ctx.stroke();

    // النقط: ٨ نسخ sprite بشفافيات جاهزة (من غير globalAlpha لكل نقطة)
    let sprites = dotSpriteRef.current;
    if (!sprites) {
      sprites = [];
      for (let k = 0; k < 8; k += 1) {
        const c = document.createElement("canvas");
        c.width = 4;
        c.height = 4;
        const sc = c.getContext("2d");
        if (sc) {
          const g = sc.createRadialGradient(2, 2, 0, 2, 2, 2);
          const al = (k + 1) / 8;
          g.addColorStop(0, `rgba(240,253,255,${al})`);
          g.addColorStop(0.55, `rgba(215,245,255,${al * 0.85})`);
          g.addColorStop(1, "rgba(190,235,255,0)");
          sc.fillStyle = g;
          sc.fillRect(0, 0, 4, 4);
        }
        sprites.push(c);
      }
      dotSpriteRef.current = sprites;
    }
    const pr = Math.max(2.6, W / 55);
    for (let i = 0; i < cloud.n; i += 1) {
      const b = Math.min(7, Math.max(0, (cloud.as[i] * 8) | 0));
      ctx.drawImage(sprites[b], cloud.xs[i] * W - pr / 2, cloud.ys[i] * H - pr / 2, pr, pr);
    }

    // الكنتور: توهّج بخطوط متعددة بدل shadowBlur (أسرع بكتير على المعالج)
    const segs = cloud.segs;
    if (segs.length) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let i = 0; i < segs.length; i += 4) {
        ctx.moveTo(segs[i] * W, segs[i + 1] * H);
        ctx.lineTo(segs[i + 2] * W, segs[i + 3] * H);
      }
      const glow: [number, string][] = [
        [W / 60, "rgba(95,228,255,0.16)"],
        [W / 190, "rgba(150,245,255,0.45)"],
        [Math.max(1.4, W / 320), "rgba(245,255,255,0.95)"],
      ];
      for (const [lw, color] of glow) {
        ctx.lineWidth = lw;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
    }

    const tipR = Math.max(2.6, W / 130);
    const dot = (x: number, y: number, r: number, rgb: string) => {
      for (const [k, a] of [
        [2.6, 0.12],
        [1.7, 0.25],
        [1, 0.95],
      ] as [number, number][]) {
        ctx.fillStyle = `rgba(${rgb},${a})`;
        ctx.beginPath();
        ctx.arc(x, y, r * k, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    for (const i of [4, 8, 12, 16, 20]) dot(pts[i].x * W, pts[i].y * H, tipR, "255,140,205");
    const cx = [5, 9, 13, 17].reduce((a, i) => a + pts[i].x, 0) / 4;
    const cy = [5, 9, 13, 17].reduce((a, i) => a + pts[i].y, 0) / 4;
    dot(cx * W, cy * H, tipR * 1.1, "255,175,70");
    ctx.fillStyle = "rgba(190,235,255,0.55)";
    for (let i = 0; i < 21; i += 1) {
      if ([4, 8, 12, 16, 20].includes(i)) continue;
      ctx.beginPath();
      ctx.arc(pts[i].x * W, pts[i].y * H, Math.max(1.4, W / 320), 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // رسم الإيد على canvas: شبكة مثلثات مغطّية (أو هيكل خطوط لو المستخدم اختار)
  const drawHand = (ctx: CanvasRenderingContext2D, pts: Pt[], W: number, H: number, mode: "mesh" | "skeleton") => {
    const px = (i: number) => [pts[i].x * W, pts[i].y * H] as [number, number];
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (mode === "mesh") {
      // التعبئة والحدود في مسار واحد لكل واحدة — أخف على المعالج
      ctx.beginPath();
      for (const [a, b, c] of MESH) {
        const A = px(a);
        const B = px(b);
        const C = px(c);
        ctx.moveTo(A[0], A[1]);
        ctx.lineTo(B[0], B[1]);
        ctx.lineTo(C[0], C[1]);
        ctx.closePath();
      }
      ctx.fillStyle = "rgba(52,211,153,0.22)";
      ctx.fill();
      ctx.strokeStyle = "rgba(110,231,183,0.75)";
      ctx.lineWidth = Math.max(1, W / 400);
      ctx.stroke();
    } else {
      const CONN = [
        [0, 1], [1, 2], [2, 3], [3, 4],
        [0, 5], [5, 6], [6, 7], [7, 8],
        [5, 9], [9, 10], [10, 11], [11, 12],
        [9, 13], [13, 14], [14, 15], [15, 16],
        [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
      ];
      ctx.strokeStyle = "rgba(52,211,153,0.8)";
      ctx.lineWidth = Math.max(1.5, W / 340);
      ctx.beginPath();
      for (const [a, b] of CONN) {
        const A = px(a);
        const B = px(b);
        ctx.moveTo(A[0], A[1]);
        ctx.lineTo(B[0], B[1]);
      }
      ctx.stroke();
    }
    // نقاط المفاصل
    ctx.fillStyle = "rgba(250,204,21,0.9)";
    const r = Math.max(1.6, W / 260);
    for (let i = 0; i < 21; i += 1) {
      const P = px(i);
      ctx.beginPath();
      ctx.arc(P[0], P[1], r, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // حلقة الرسم: ٦٠ فريم/ثانية — بتاخد آخر قراءة خام + توقّع بسيط للسرعة عشان تسبق الحركة
  const drawLoop = useCallback(() => {
    const drawT0 = performance.now();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const raw = rawRef.current;
    if (canvas && ctx) {
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      const fresh = raw && performance.now() - raw.t < 450;
      if (fresh && raw) {
        // توقّع: بنكمل الحركة بمقدار ~٤٥ مللي ثانية قدام
        let target = raw.pts;
        if (raw.prev && raw.prev.length === raw.pts.length) {
          const dt = Math.max(1 / 120, (raw.t - raw.prevT) / 1000);
          const lead = 0.045;
          target = raw.pts.map((p, i) => {
            const vx = (p.x - raw.prev![i].x) / dt;
            const vy = (p.y - raw.prev![i].y) / dt;
            return {
              x: Math.min(1.05, Math.max(-0.05, p.x + vx * lead)),
              y: Math.min(1.05, Math.max(-0.05, p.y + vy * lead)),
              z: p.z,
            };
          });
        }
        const prevDraw = drawPosRef.current;
        // interpolation حقيقي بالوقت: الحركة بتوصل للنقطة الجديدة في نفس مدة الفاصل بين التحليلات
        const nowDraw = performance.now();
        const dtDraw = Math.min(140, nowDraw - (lastDrawAtRef.current || nowDraw - 16));
        lastDrawAtRef.current = nowDraw;
        const tau = Math.max(30, detectIntervalRef.current * 0.55);
        const k = 1 - Math.exp(-dtDraw / tau);
        const drawn =
          prevDraw && prevDraw.length === target.length
            ? target.map((p, i) => ({
                x: prevDraw[i].x + (p.x - prevDraw[i].x) * k,
                y: prevDraw[i].y + (p.y - prevDraw[i].y) * k,
                z: p.z,
              }))
            : target.map((p) => ({ ...p }));
        drawPosRef.current = drawn;
        if (meshMode === "cloud") {
          const cloud = cloudRef.current;
          if (cloud && performance.now() - cloud.t < 450 && cloud.n > 0) {
            const small = cloudCanvasRef.current ?? (cloudCanvasRef.current = document.createElement("canvas"));
            const SW = 200;
            const SH = Math.round((SW * H) / W);
            if (small.width !== SW || small.height !== SH) {
              small.width = SW;
              small.height = SH;
            }
            const sctx = small.getContext("2d");
            if (sctx) {
              if (cloudDirtyRef.current) {
                cloudDirtyRef.current = false;
                sctx.clearRect(0, 0, SW, SH);
                drawCloud(sctx, cloud, drawn, SW, SH);
              }
              ctx.drawImage(small, 0, 0, W, H);
            }
          }
        } else {
          drawHand(ctx, drawn, W, H, meshMode);
        }
      } else if (drawPosRef.current) {
        drawPosRef.current = null;
      }
    }
    drawMsRef.current = drawMsRef.current ? drawMsRef.current * 0.9 + (performance.now() - drawT0) * 0.1 : performance.now() - drawT0;
    (window as any).__signDraw = Math.round(drawMsRef.current);
    const win = drawWinRef.current;
    const tNow = performance.now();
    if (!win.t) win.t = tNow;
    win.frames += 1;
    if (tNow - win.t >= 1000) {
      setDrawFps(Math.round((win.frames * 1000) / (tNow - win.t)));
      win.t = tNow;
      win.frames = 0;
    }
    drawRafRef.current = requestAnimationFrame(drawLoop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meshMode]);

  // حلقة التحليل: بتحاول ٦٠ تحليل/ثانية، ولو الجهاز اتعب بترجع لـ٣٠ لوحدها.
  // النقاط بتعدّي على منعّم One Euro قبل الرسم والتصنيف — ناعم من غير تأخير.
  const nextTs = () => {
    tsRef.current += 33;
    return tsRef.current;
  };

  // الـWorker بيتبني مرة واحدة لما الكاميرا تشتغل. لو المتصفح مش بيدعم OffscreenCanvas
  // (Safari أقل من ١٦٫٤) أو الـWorker فشل، بترجع للمسار القديم على الـmain thread
  // من غير ما المستخدم يحس بحاجة.
  const startWorker = useCallback(() => {
    if (workerRef.current || workerModeRef.current) return;
    const capable =
      typeof Worker !== "undefined" &&
      typeof OffscreenCanvas !== "undefined" &&
      typeof createImageBitmap === "function";
    if (!capable) {
      (window as any).__signWorker = { mode: "main", reason: "unsupported" };
      return;
    }
    try {
      const w = new Worker(new URL("/src/workers/handLandmarker.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (ev: MessageEvent) => {
        const m = ev.data ?? {};
        if (m.type === "ready") {
          workerModeRef.current = true;
          (window as any).__signWorker = { mode: "worker", reason: "", errors: workerErrRef.current };
          return;
        }
        if (m.type === "boot-error") {
          workerModeRef.current = false;
          (window as any).__signWorker = { mode: "main", reason: "boot", err: m.message };
          return;
        }
        const p = workerPendingRef.current;
        if (!p || p.id !== m.id) return;
        workerPendingRef.current = null;
        if (m.type === "result") p.done({ landmarks: m.landmarks ?? [] });
        else p.fail(new Error(String(m.message || "worker-error")));
      };
      w.onerror = () => {
        workerErrRef.current += 3;
        workerModeRef.current = false;
        workerPendingRef.current = null;
        (window as any).__signWorker = { mode: "main", reason: "onerror" };
      };
      workerRef.current = w;
      // بنبعت نفس الـdelegate اللي البنشمارك اختاره هنا — الـWorker مش بيعمل بنشمارك تاني
      try {
        w.postMessage({ type: "init", delegate: delegateRef.current === "GPU" ? "GPU" : "CPU" });
      } catch {
        /* لو فشل، الـworker هيرجع boot-error والواجهة تكمل على الـmain thread */
      }
      (window as any).__signWorker = { mode: "probing", reason: "" };
    } catch (e) {
      (window as any).__signWorker = { mode: "main", reason: "spawn", err: String(e).slice(0, 120) };
    }
  }, []);

  // قراءة واحدة: الـWorker لو شغّال، وإلا الموديل على الـmain thread
  const detectOnce = useCallback(async (src: HTMLCanvasElement | HTMLVideoElement, lm: any) => {
    const w = workerRef.current;
    if (workerModeRef.current && w) {
      try {
        const bmp = await createImageBitmap(src as HTMLVideoElement);
        const ts = nextTs();
        return await new Promise<{ landmarks: any[] }>((resolve, reject) => {
          const id = workerSeqRef.current + 1;
          workerSeqRef.current = id;
          const timer = window.setTimeout(() => {
            if (workerPendingRef.current?.id === id) workerPendingRef.current = null;
            reject(new Error("worker-timeout"));
          }, 4000);
          workerPendingRef.current = {
            id,
            done: (m) => {
              window.clearTimeout(timer);
              resolve(m);
            },
            fail: (e) => {
              window.clearTimeout(timer);
              reject(e);
            },
          };
          w.postMessage({ type: "detect", id, bitmap: bmp, ts }, [bmp]);
        });
      } catch (e) {
        workerErrRef.current += 1;
        (window as any).__signWorkerErr = String(e).slice(0, 140);
        if (workerErrRef.current >= 3) {
          workerModeRef.current = false;
          try {
            w.terminate();
          } catch {
            /* قفل خلاص */
          }
          workerRef.current = null;
          workerPendingRef.current = null;
          (window as any).__signWorker = { mode: "main", reason: "failed", errors: workerErrRef.current };
        }
      }
    }
    return lm.detectForVideo(src, nextTs());
  }, []);

  const detectLoop = useCallback(async () => {
    const v = videoRef.current;
    const lm = landmarkerRef.current;
    if (!v || !lm) {
      schedRef.current();
      return;
    }
    // أثناء التسجيل والتحليل بعد كده: الحلقة الحية بتقف —
    // الموديل واحد بوضع VIDEO، ومينفعش اتنين يغذّوه بتوقيتات مختلفة في نفس الوقت
    if (recBusyRef.current) {
      schedRef.current();
      return;
    }
    const gate = performance.now();
    const due = gate - lastDetectAtRef.current >= detectIntervalRef.current;
    if (v.readyState >= 2 && v.currentTime !== lastVideoTimeRef.current && !busyDetectRef.current && due) {
      lastVideoTimeRef.current = v.currentTime;
      lastDetectAtRef.current = gate;
      busyDetectRef.current = true;
      const now = performance.now();
      const t0 = now;
      try {
        // مسار الإدخال: كانفس ١٦٠×١٢٠ أو الفيديو مباشرة — بنقيس الاتنين مرة واحدة
        // على الجهاز ده (٤ قراءات لكل واحد) ونحفظ الأسرع، زي اختيار الـdelegate.
        const mode = inputModeRef.current;
        const ipr = inputProbeRef.current;
        // في وضع الـWorker التصغير بيحصل جوه الـWorker، فمش محتاجين كانفس هنا
        const useCanvas = !workerModeRef.current && (mode ? mode === "canvas" : ipr.c.length < ipr.v.length);
        let src: HTMLCanvasElement | HTMLVideoElement = v;
        if (useCanvas) {
          const small = srcCanvasRef.current ?? (srcCanvasRef.current = document.createElement("canvas"));
          if (small.width !== SRC_W || small.height !== SRC_H) {
            small.width = SRC_W;
            small.height = SRC_H;
          }
          const sctx0 = small.getContext("2d");
          if (sctx0) {
            sctx0.drawImage(v, 0, 0, SRC_W, SRC_H);
            src = small;
          }
        }
        usedCanvasRef.current = useCanvas && src !== v;
        const res = await detectOnce(src, lm);
        // أي قراءة ناجحة بتصفّر عدّاد الأخطاء — البانر بيظهر بس لو الموديل واقف فعلًا
        errCountRef.current = 0;
        if (engineIssueRef.current) {
          engineIssueRef.current = false;
          setEngineIssue(false);
        }
        const hands = res?.landmarks ?? [];
        if (addRecRef.current) addRecRef.current.frames += 1;

        if (hands.length > 0) {
          // تنعيم One Euro لكل نقطة من الـ٢١
          const raw: Pt3[] = (hands[0] as Pt[]).map((p) => ({ x: p.x, y: p.y, z: p.z }));
          // الرسم بياخد الخام على طول (مفيش تأخير)، والتصنيف بياخد المتنعّم
          const prevRaw = rawRef.current;
          rawRef.current = {
            pts: raw.map((p) => ({ x: p.x, y: p.y, z: p.z }) as Pt),
            t: now,
            prev: prevRaw ? prevRaw.pts : null,
            prevT: prevRaw ? prevRaw.t : now,
          };
          const filtered = smootherRef.current.smooth(raw, now) as Pt[];
          targetRef.current = filtered;
          // سحابة النقط: النقط كل ٣ قراءات، والكنتور كل قرايتين — أخف على المعالج
          if (meshModeRef.current === "cloud") {
            frameNoRef.current += 1;
            // الخريطة والكنتور والنقط بيتبنوا كل ٣ قراءات — وبينهم بنعيد استخدام اللي عندنا
            if (frameNoRef.current % 3 === 1) buildCloud(filtered, now, true, true);
            else if (cloudRef.current) cloudRef.current.t = now;
          }
          // تسجيل «أضف إشارة»: بنجمع نقاط الإيد في نافذة التسجيل
          const ar = addRecRef.current;
          if (ar && ar.pts.length < 40) ar.pts.push(filtered.map((p) => ({ x: p.x, y: p.y })));
          if (ar) ar.okFrames += 1;

          // مصنّف الكلمات: آخر ٢٤ فريم — لو الإيد بتتحرك بنجرّب الكلمات
          const wt = wordTrackerRef.current;
          if (wt?.ready) {
            wt.push(filtered, v.videoWidth || 640, v.videoHeight || 480);
            if (!wordGuessRef.current && now - lastWordTryRef.current > 400) {
              lastWordTryRef.current = now;
              const hit = wt.tryClassify();
              (window as any).__signDtw = {
                word: hit?.word ?? null,
                conf: hit ? Math.round(hit.confidence * 100) / 100 : null,
                frames: wt.frames(),
                motion: Math.round(wt.motion() * 100) / 100,
                ms: hit ? Math.round(hit.ms * 10) / 10 : null,
              };
              if (wordIsConfident(hit)) {
                wordGuessRef.current = true;
                setWordGuess(hit);
                wordRef.current = "";
                setWord("");
                holdRef.current = { code: "", since: 0, fired: false };
                setProgress(0);
              }
            }
          }
          lastSeenAtRef.current = performance.now();
          if (lastSeenRef.current !== true) {
            lastSeenRef.current = true;
            setHandSeen(true);
          }
          awayRef.current = 0;

          // تسجيل الإيد: بنعدّ الفريمات اللي الإيد فيها كاملة
          const c = calibRef.current;
          if (c) {
            const inside = filtered.every((p) => p.x > -0.02 && p.x < 1.02 && p.y > -0.02 && p.y < 1.02);
            const palm = Math.hypot(filtered[9].x - filtered[0].x, filtered[9].y - filtered[0].y);
            const full = inside && palm > 0.05;
            c.frames += 1;
            if (full) {
              c.ok += 1;
              if (c.samples.length < 150) c.samples.push(filtered.map((p) => ({ x: p.x, y: p.y, z: p.z })));
            }
            const left = Math.max(0, c.until - now);
            setCalib({ state: "running", remaining: left, ok: full });
            if (left <= 0) {
              calibRef.current = null;
              const letter = CALIB_LETTERS[calibLetterRef.current] ?? "";
              const good = c.ok >= c.frames * 0.7 && c.samples.length > 5;
              if (good && letter) {
                const vw = v.videoWidth || 640;
                const vh = v.videoHeight || 480;
                const take = c.samples.slice(0, 15).map((sm) =>
                  normalizeHand(sm.map((q) => [q.x, q.y, q.z]), vw, vh),
                );
                void addPersonal(letter, take).then(async () => {
                  const all = await loadPersonal();
                  personalRef.current = all;
                  setPersonalCounts(countByLetter(all));
                });
              }
              if (c.ok >= c.frames * 0.7 && c.samples.length > 5) {
                const palmSize =
                  c.samples.reduce((a, s) => a + Math.hypot(s[9].x - s[0].x, s[9].y - s[0].y), 0) / c.samples.length;
                const angleDeg =
                  c.samples.reduce((a, s) => a + (Math.atan2(s[9].x - s[0].x, -(s[9].y - s[0].y)) * 180) / Math.PI, 0) /
                  c.samples.length;
                const profile: HandProfile = {
                  palmSize: Math.round(palmSize * 1000) / 1000,
                  angleDeg: Math.round(angleDeg),
                  jitter: Math.round(jitterScore(c.samples) * 10000) / 10000,
                  at: new Date().toISOString(),
                };
                try {
                  localStorage.setItem(HAND_PROFILE_KEY, JSON.stringify(profile));
                } catch {
                  /* التخزين مش متاح */
                }
                handProfileRef.current = profile;
                setHandProfile(profile);
              }
              const next = calibLetterRef.current + 1;
              if (good && letter && next < CALIB_LETTERS.length) {
                calibLetterRef.current = next;
                calibRef.current = { until: performance.now() + CALIB_MS, frames: 0, ok: 0, samples: [] };
                setCalib({ state: "running", remaining: CALIB_MS, ok: false });
                toast.message(`تمام ✓ — سجّل حرف «${CALIB_LETTERS[next]}» (${next + 1}/${CALIB_LETTERS.length})`);
              } else if (good && letter) {
                setCalib({ state: "done", remaining: 0, ok: true });
                toast.success(`اتعايرت على ${CALIB_LETTERS.length} حروف ✓ — بفهم إيدك أحسن دلوقتي`);
              } else {
                setCalib({ state: "idle", remaining: 0, ok: false });
                toast.error(`ما شفتش إيدك كاملة على حرف «${letter}» — جرّب تاني`);
              }
            }
          }

          // التصنيف بمقارنة البصمات الحقيقية (k-NN) — مفيش تخمين يدوي
          let code = "?";
          let shape: { letter: string; name: string } | null = null;
          const fpSet = fpRef.current;
          if (fpSet) {
            const hp = handProfileRef.current;
            // سماحية أوسع شوية لو الإيد بعيدة/مرتعشة (من تسجيل الإيد)
            const maxD = hp ? 4.5 + Math.min(1.2, hp.jitter * 40) : 4.5;
            const match = classify(
              filtered.map((p) => [p.x, p.y, p.z ?? 0]),
              fpSet,
              {
                W: v.videoWidth || 640,
                H: v.videoHeight || 480,
                maxDistance: maxD,
                personal: personalRef.current,
                personalBoost: 1.35,
                personalOverrideMin: 3,
              },
            );
            if (match) {
              const gap = match.runnerUp ? match.runnerUp.distance - match.distance : 9;
              const alt = match.runnerUp && gap < 0.35 ? match.runnerUp.label : "";
              shape = {
                letter: match.label,
                name: alt ? `ثقة ${match.confidence}% · قريب منه: ${alt}` : `ثقة ${match.confidence}%`,
              };
              code = `fp:${match.label}`;
            }
          }
          const liveKey = shape ? shape.letter : "?";
          if (lastLiveRef.current !== liveKey) {
            lastLiveRef.current = liveKey;
            setLive(shape ? { letter: shape.letter, name: shape.name } : null);
          }

          // حركة الإيد
          const wrist = filtered[0];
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
                schedRef.current();
                return;
              }
            }
          }

          // ثبات الشكل = حرف (بنوقف الحروف طول ما كارت كلمة معروض)
          const h = holdRef.current;
          if (shape && !wordGuessRef.current) {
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
                if (shape.letter === "ظ / ط") {
                  setPendingLetter("ظط");
                } else {
                  wordRef.current += shape.letter;
                  setWord(wordRef.current);
                }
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
            smootherRef.current.reset();
            cloudRef.current = null;
          }
          holdRef.current = { code: "", since: 0, fired: false };
          trailRef.current = [];
          if (wordGuessRef.current) {
            wordGuessRef.current = false;
            setWordGuess(null);
          }
          wordTrackerRef.current?.reset();
          if (!awayRef.current) awayRef.current = nowAway;
          if (nowAway - awayRef.current > AWAY_MS && wordRef.current) commitWord(wordRef.current);
        }
      } catch (e) {
        (window as any).__signErr = String(e).slice(0, 160);
        errCountRef.current += 1;
        if (errCountRef.current >= 12 && !engineIssueRef.current) {
          engineIssueRef.current = true;
          setEngineIssue(true);
        }
      } finally {
        // قياس تكلفة التحليل وضبط المعدل: سريع لو الجهاز قادر، ٣٠ لو بطيء
        const cost = performance.now() - t0;
        framesCountRef.current += 1;
        // حرس التشغيل: بنحكم بعد ما نسخّن (أول ٦ قراءات بتشيل بناء الموديل والـshader)
        // وبنطلب سلسلة قراءات بطيئة متتالية — مش قراءة واحدة عابرة
        if (framesCountRef.current > 6 && !lightModeRef.current) {
          if (delegateRef.current === "GPU") {
            gpuSlowStreakRef.current = cost > 400 ? gpuSlowStreakRef.current + 1 : 0;
            if (gpuSlowStreakRef.current >= 3) void downgradeToCpu("gpu-slow-runtime");
          } else if (delegateRef.current === "CPU" && !addRecRef.current) {
            slowStreakRef.current = cost > 400 ? slowStreakRef.current + 1 : 0;
            if (slowStreakRef.current >= 6) {
              // الجهاز مش قادر على الكاميرا خالص — بنطلع من وضع الكاميرا بوضوح
              lightModeRef.current = true;
              setLightMode(true);
              stopCam(false);
              toast.error("جهازك مش سريع كفاية للكاميرا — استخدم التعلّم والصور");
              slowStreakRef.current = 0;
            }
          }
        }
        if (!inputModeRef.current && !workerModeRef.current) {
          // أول ٦ قراءات تسخين — مش بنقيس عليها عشان القرار يطلع صح
          probeSkipRef.current += 1;
        }
        if (!inputModeRef.current && !workerModeRef.current && probeSkipRef.current > 6) {
          const pr = inputProbeRef.current;
          (usedCanvasRef.current ? pr.c : pr.v).push(cost);
          if (pr.v.length >= 4 && pr.c.length >= 4) {
            const best = (a: number[]) => Math.min(...a);
            const vMs = best(pr.v);
            const cMs = best(pr.c);
            const chosen: "video" | "canvas" = cMs < vMs ? "canvas" : "video";
            inputModeRef.current = chosen;
            try {
              localStorage.setItem("mansitk-sign-input", chosen);
            } catch {
              /* التخزين مش متاح */
            }
            (window as any).__signInput = { video: Math.round(vMs), canvas: Math.round(cMs), chosen };
          }
        }
        detectCostRef.current = detectCostRef.current ? detectCostRef.current * 0.85 + cost * 0.15 : cost;
        // الفاصل بين التحليلات = تكلفة التحليل نفسها. لو أبطأ من ٥٠ مللي بنثبت على ١٠ تحليل/ث
        // والرسم بيعمل interpolation بين آخر قراءتين، فالحركة تفضل ناعمة.
        const c = detectCostRef.current;
        // أجهزة بطيئة: ٥ تحليل/ث كحد أقصى، والرسم بيعمل interpolation بين القراءات
        detectIntervalRef.current =
          c > 60 ? Math.min(200, Math.max(100, Math.round(c * 1.1))) : Math.max(16, Math.round(c * 1.1));
        busyDetectRef.current = false;
        const arRec = addRecRef.current;
        if (arRec && performance.now() >= arRec.until) void finishAddTake();
        rateTickRef.current += 1;
        const win = rateWinRef.current;
        if (!win.t) win.t = now;
        win.frames += 1;
        if (now - win.t >= 1000) {
          const measured = Math.round((win.frames * 1000) / (now - win.t));
          setDetectMs(Math.round(detectCostRef.current));
          if (addRecRef.current) {
            const a = addRecRef.current;
            setAddProg({ running: true, take: a.take, left: Math.max(0, a.until - performance.now()), word: a.word });
          }
          setRate((prev) => ({
            fps: prev.fps ? Math.round(prev.fps * 0.5 + measured * 0.5) : measured,
            interval: Math.round(detectIntervalRef.current),
          }));
          win.t = now;
          win.frames = 0;
        }
        (window as any).__sign = {
          frames: ((window as any).__sign?.frames || 0) + 1,
          hands: (window as any).__sign?.hands || 0,
          interval: Math.round(detectIntervalRef.current),
          cost: Math.round(detectCostRef.current),
          profile: Boolean(handProfileRef.current),
          cloud: cloudRef.current?.n ?? 0,
          mask: maskOkRef.current,
          worker: (window as any).__signWorker?.mode ?? "main",
        };
      }
    }
    schedRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speak]);

  // الجدولة: requestVideoFrameCallback لو متاح (فريم واحد لكل معالجة)، وإلا rAF
  useEffect(() => {
    schedRef.current = () => {
      const v = videoRef.current;
      if (v && typeof (v as any).requestVideoFrameCallback === "function") {
        (v as any).requestVideoFrameCallback(() => detectLoopRef.current());
      } else {
        rafRef.current = requestAnimationFrame(() => detectLoopRef.current());
      }
    };
  }, []);
  const detectLoopRef = useRef<() => void>(() => {});
  useEffect(() => {
    detectLoopRef.current = detectLoop;
  }, [detectLoop]);

  // تحميل الموديل: بنشمارك حقيقي (٥ تسخين + ١٠ قراءات لكل delegate) مرة واحدة،
  // والنتيجة تتخزن على الجهاز. وفي زرار يدوي يقلب GPU/CPU لو حب.
  const loadVision = async () => {
    if (visionRef.current && filesetRef.current) return { vision: visionRef.current, fileset: filesetRef.current };
    const bundleUrl = ["/mediapipe", "vision_bundle.mjs"].join("/");
    const vision: any = await import(/* @vite-ignore */ bundleUrl);
    const fileset = await vision.FilesetResolver.forVisionTasks("/mediapipe/wasm");
    visionRef.current = vision;
    filesetRef.current = fileset;
    return { vision, fileset };
  };

  const makeLm = async (delegate: "GPU" | "CPU") => {
    const { vision, fileset } = await loadVision();
    return vision.HandLandmarker.createFromOptions(fileset, {
      runningMode: "VIDEO" as const,
      numHands: 1,
      minHandDetectionConfidence: 0.4,
      minHandPresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
      baseOptions: { modelAssetPath: "/mediapipe/hand_landmarker.task", delegate },
    });
  };

  // إنشاء الموديل بيتعمل مرتين لو أول مرة فشلت (تحميل ٧٫٨ ميجا من الأصل بيفشل أحيانًا)
  const makeLmRetry = async (delegate: "GPU" | "CPU") => {
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await makeLm(delegate);
      } catch (e) {
        lastErr = e;
        (window as any).__signModelErr = `attempt ${attempt + 1}: ${String(e).slice(0, 160)}`;
        await new Promise((r) => window.setTimeout(r, 500));
      }
    }
    throw lastErr;
  };

  let benchTs = 1000;
  const bench = async (lm: any, abortOver = Infinity) => {
    const c = document.createElement("canvas");
    c.width = SRC_W;
    c.height = SRC_H;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#8a8a8a";
      ctx.fillRect(0, 0, SRC_W, SRC_H);
    }
    // ٣ تسخين مش بتتحسب — ولو قراءة واحدة عدّت الحد، بنقطع فورًا (مش بنسيب المستخدم يستنى)
    for (let i = 0; i < 3; i += 1) {
      benchTs += 33;
      const w0 = performance.now();
      lm.detectForVideo(c, benchTs);
      if (performance.now() - w0 > abortOver) return Infinity;
    }
    const t0 = performance.now();
    for (let i = 0; i < 3; i += 1) {
      benchTs += 33;
      lm.detectForVideo(c, benchTs);
    }
    const ms = (performance.now() - t0) / 3;
    return Number.isFinite(ms) && ms > 0 ? ms : Infinity;
  };

  async function ensureModel() {
    if (landmarkerRef.current) return true;
    setLoadingModel(true);
    setBenchMsg("بجرب أسرع وضع…");
    try {
      const stored = (() => {
        try {
          return localStorage.getItem("mansitk-sign-delegate");
        } catch {
          return null;
        }
      })();
      const benchSaved = (() => {
        try {
          const raw = localStorage.getItem("mansitk-sign-bench");
          return raw ? (JSON.parse(raw) as { gpu?: number; cpu?: number }) : null;
        } catch {
          return null;
        }
      })();

      // اختيار CPU محفوظ = مسار سريع مباشر. اختيار GPU محفوظ مش بنثق بيه:
      // لازم يعدي البنشمارك كل مرة، لأن GPU بطيء على أجهزة كتير.
      if (stored === "CPU") {
        try {
          landmarkerRef.current = await makeLmRetry("CPU");
          setDelegate("CPU");
          delegateRef.current = "CPU";
          (window as any).__signDelegate = "CPU";
          return true;
        } catch {
          /* هنكمل بالبنشمارك */
        }
      }

      let gpuMs = benchSaved?.gpu && benchSaved.gpu > 0 ? benchSaved.gpu : Infinity;
      let cpuMs = benchSaved?.cpu && benchSaved.cpu > 0 ? benchSaved.cpu : Infinity;
      let gpuLm: any = null;
      let cpuLm: any = null;
      let gpuErr: string | null = null;

      if (!Number.isFinite(gpuMs)) {
        try {
          gpuLm = await makeLmRetry("GPU");
          gpuMs = await bench(gpuLm, 600);
        } catch (e) {
          gpuErr = String(e).slice(0, 140);
          gpuMs = Infinity;
        }
      }
      if (!Number.isFinite(cpuMs)) {
        try {
          cpuLm = await makeLmRetry("CPU");
          cpuMs = await bench(cpuLm);
        } catch (e) {
          cpuMs = Infinity;
          gpuErr = `${gpuErr ?? ""} cpu:${String(e).slice(0, 100)}`;
        }
      }
      try {
        localStorage.setItem("mansitk-sign-bench", JSON.stringify({
          gpu: Number.isFinite(gpuMs) ? Math.round(gpuMs) : 0,
          cpu: Number.isFinite(cpuMs) ? Math.round(cpuMs) : 0,
        }));
      } catch {
        /* التخزين مش متاح */
      }

      // GPU بس لو أسرع بفرق واضح (٢٠٪+) — غير كده CPU لأنه أثبت
      const useGpu = Number.isFinite(gpuMs) && gpuMs * 1.2 < cpuMs;
      const pick: "GPU" | "CPU" = useGpu ? "GPU" : "CPU";
      if (pick === "GPU") {
        landmarkerRef.current = gpuLm ?? (await makeLmRetry("GPU"));
        try {
          cpuLm?.close?.();
        } catch {
          /* تجاهل */
        }
      } else {
        landmarkerRef.current = cpuLm ?? (await makeLmRetry("CPU"));
        try {
          gpuLm?.close?.();
        } catch {
          /* تجاهل */
        }
      }
      // بعد البنشمارك بنرفع عدّاد التوقيت فوق أي قيمة استخدمها القياس
      tsRef.current = Math.max(tsRef.current, 1000000);
      (window as any).__signDelegate = pick;
      (window as any).__signProbe = {
        gpu: Number.isFinite(gpuMs) ? Math.round(gpuMs) : null,
        cpu: Number.isFinite(cpuMs) ? Math.round(cpuMs) : null,
        chosen: pick,
        gpuErr,
      };
      setDelegate(pick);
      delegateRef.current = pick;
      return true;
    } catch (e) {
      (window as any).__signModelErr = String(e).slice(0, 220);
      toast.error("تعذّر تحميل محرّك تحليل الإيد — تأكد إن النت شغال وجرّب تاني");
      return false;
    } finally {
      setBenchMsg("");
      setLoadingModel(false);
    }
  }

  // زرار يدوي: يقلب بين GPU و CPU ويعيد بناء الموديل، والاختيار بيتخزن
  async function switchDelegate(next: "GPU" | "CPU") {
    if (next === delegate) return;
    try {
      landmarkerRef.current?.close?.();
    } catch {
      /* تجاهل */
    }
    landmarkerRef.current = null;
    setDelegate(next);
    delegateRef.current = next;
    try {
      localStorage.setItem("mansitk-sign-delegate", next);
    } catch {
      /* التخزين مش متاح */
    }
    try {
      landmarkerRef.current = await makeLm(next);
      (window as any).__signDelegate = next;
      toast.success(next === "GPU" ? "شغّال على GPU" : "شغّال على المعالج (CPU)");
    } catch {
      landmarkerRef.current = null;
      toast.error("الموديل ده مش شغال على جهازك — رجّعنا للمعالج");
      try {
        localStorage.removeItem("mansitk-sign-delegate");
      } catch {
        /* تجاهل */
      }
      setDelegate("CPU");
      landmarkerRef.current = await makeLm("CPU");
    }
  }

  // ===== «أضف إشارة»: تسجيل كلمة جديدة من المستخدم =====
  async function refreshWords() {
    const local = await loadLocalWords();
    setLocalWords(local);

    // بنجمع: كلماتي المحلية + الكلمات المعتمدة من المنصة، وكلها بتدخل نفس المصنّف
    const byWord = new Map<string, number[][][]>();
    for (const w of local) {
      const list = byWord.get(w.word) ?? [];
      list.push(w.sequence);
      byWord.set(w.word, list);
    }
    let approved: string[] = [];
    try {
      const { data, error } = await supabase
        .from("sign_prototypes")
        .select("word, sequence")
        .eq("status", "approved")
        .limit(1000);
      if (!error && data) {
        const rows = data as { word: string; sequence: number[][] }[];
        approved = [...new Set(rows.map((r) => r.word))];
        for (const r of rows) {
          const list = byWord.get(r.word) ?? [];
          list.push(r.sequence);
          byWord.set(r.word, list);
        }
      }
    } catch {
      /* الجدول مش موجود — بنكمل بالمحلي */
    }
    setApprovedWords(approved);

    const entries = [...byWord.entries()].map(([word, sequences]) => ({ word, sequences }));
    addedClassesRef.current = entries;
    wordTrackerRef.current?.addClasses(entries);
    setAddedWords(entries.map((e) => e.word));
  }

  async function uploadWord(word: string, sequence: number[][]) {
    try {
      const { data } = await supabase.auth.getUser();
      const uid = data?.user?.id;
      if (!uid) return false;
      const { error } = await supabase
        .from("sign_prototypes")
        .insert({ word, sequence, frames: sequence.length, dim: 42, created_by: uid });
      return !error;
    } catch {
      return false;
    }
  }

  function startAddWord() {
    const w = addWordText.trim();
    if (!w) {
      toast.error("اكتب الكلمة الأول");
      return;
    }
    if (!camOn) {
      toast.error("شغّل الكاميرا الأول");
      return;
    }
    addRecRef.current = { word: w, take: 1, until: performance.now() + ADD_TAKE_MS, frames: 0, okFrames: 0, pts: [] };
    setAddProg({ running: true, take: 1, left: ADD_TAKE_MS, word: w });
    toast.message(`سجّل «${w}» — التسجيل ١ من ${ADD_TAKES}`);
  }

  async function finishAddTake() {
    const ar = addRecRef.current;
    if (!ar) return;
    addRecRef.current = null;
    const ratio = ar.frames ? ar.okFrames / ar.frames : 0;
    if (ratio < ADD_MIN_HAND_RATIO || ar.pts.length < 12) {
      setAddProg({ running: false, take: ar.take, left: 0, word: ar.word });
      toast.error(`مرفوض — الإيد اتعرّف عليها في ${Math.round(ratio * 100)}٪ من الفريمات، والمطلوب ٨٠٪`);
      return;
    }
    const v = videoRef.current;
    const seq = await buildSequence(ar.pts, v?.videoWidth || 640, v?.videoHeight || 480);
    if (!seq) {
      setAddProg({ running: false, take: ar.take, left: 0, word: ar.word });
      toast.error("التسجيل مش واضح — جرّب تاني");
      return;
    }
    const id = await addLocalWord(ar.word, seq, seq.length);
    const uploaded = await uploadWord(ar.word, seq);
    if (uploaded && id) await markLocalWordUploaded(id);
    await refreshWords();
    if (ar.take < ADD_TAKES) {
      addRecRef.current = {
        word: ar.word,
        take: ar.take + 1,
        until: performance.now() + ADD_TAKE_MS,
        frames: 0,
        okFrames: 0,
        pts: [],
      };
      setAddProg({ running: true, take: ar.take + 1, left: ADD_TAKE_MS, word: ar.word });
      toast.message(`تمام ✓ — التسجيل ${ar.take + 1} من ${ADD_TAKES}`);
    } else {
      setAddProg({ running: false, take: ADD_TAKES, left: 0, word: ar.word });
      setAddWordText("");
      toast.success(`اتضافت «${ar.word}» — ${ADD_TAKES} تسجيلات${uploaded ? " واترفعت" : " ومحفوظة على جهازك"}`);
    }
  }

  // GPU اتطلع بطيء في التشغيل الفعلي → نقفل عليه للجلسة كلها ونكمل CPU، ومش بنجربه تاني
  async function downgradeToCpu(reason: string) {
    if (autoDowngradedRef.current) return;
    autoDowngradedRef.current = true;
    try {
      landmarkerRef.current?.close?.();
    } catch {
      /* تجاهل */
    }
    landmarkerRef.current = null;
    try {
      landmarkerRef.current = await makeLm("CPU");
      setDelegate("CPU");
      delegateRef.current = "CPU";
      (window as any).__signDelegate = "CPU";
      (window as any).__signDowngrade = reason;
      try {
        localStorage.setItem("mansitk-sign-delegate", "CPU");
      } catch {
        /* تجاهل */
      }
      toast.message("الـGPU بطيء على جهازك — شغّال على المعالج من غير ما تحاول تاني");
    } catch {
      /* سيبها */
    }
  }

  // ===== مسار التسجيل: بنسجّل ٢٫٥ ثانية فريمات، وبعدين بنحلّلهم واحد ورا التاني =====
  async function startRecordSign() {
    if (recBusyRef.current) return;
    // لازم الكاميرا تكون شغالة — بنقفل وضع «الكاميرا مقفولة» ونطلب تشغيلها بزرار واضح
    if (!camOn) {
      lightModeRef.current = false;
      setLightMode(false);
      toast.error("دوس «شغّل الكاميرا» الأول، وبعدها «سجّل الإشارة»");
      return;
    }
    const v = videoRef.current;
    if (!v) return;
    // بنستنى أول فريم حقيقي (currentTime > 0) قبل ما نسجّل — مش بس readyState
    const waitStart = performance.now();
    while (performance.now() - waitStart < 5000 && (v.readyState < 2 || !v.videoWidth || v.currentTime === 0)) {
      await new Promise((r) => window.setTimeout(r, 100));
    }
    recBusyRef.current = true;
    errCountRef.current = 0;
    recFramesRef.current = [];
    setRecState({ phase: "recording", captured: 0, analyzed: 0, total: 0, word: null, letter: null, note: "بنسجّل… حرّك إيدك بالإشارة" });
    const snap = document.createElement("canvas");
    snap.width = 160;
    snap.height = 120;
    const sctx = snap.getContext("2d");
    const stopAt = performance.now() + RECORD_MS;
    recTimerRef.current = window.setInterval(() => {
      const vid = videoRef.current;
      if (!vid || !sctx) return;
      if (vid.readyState < 2 || !vid.videoWidth) return;
      sctx.drawImage(vid, 0, 0, 160, 120);
      // فريم أسود = الكاميرا لسه ما جابتش صورة — بنعديه بدل ما نسجّل ضلمة
      const probe = sctx.getImageData(0, 0, 160, 120).data;
      let lum = 0;
      for (let i = 0; i < probe.length; i += 400) lum += probe[i];
      if (lum <= 0) return;
      const copy = document.createElement("canvas");
      copy.width = 160;
      copy.height = 120;
      copy.getContext("2d")?.drawImage(snap, 0, 0);
      recFramesRef.current.push(copy);
      setRecState((p) => ({ ...p, captured: recFramesRef.current.length }));
      if (performance.now() >= stopAt) {
        if (recTimerRef.current) window.clearInterval(recTimerRef.current);
        recTimerRef.current = null;
        void analyzeRecorded();
      }
    }, RECORD_STEP_MS);
  }

  async function analyzeRecorded() {
    const frames = recFramesRef.current;
    const lm = landmarkerRef.current;
    setRecState((p) => ({ ...p, phase: "analyzing", total: frames.length, analyzed: 0 }));
    if (!lm || !frames.length) {
      recBusyRef.current = false;
      setRecState((p) => ({
        ...p,
        phase: "done",
        note: camOn ? "التسجيل فاضي — جرّب تاني" : "الكاميرا مش شغالة — دوس «شغّل الكاميرا» الأول",
      }));
      (window as any).__signRec = { frames: frames.length, hands: 0, word: null, letter: null, camOn };
      return;
    }
    const tracker = new WordTracker();
    tracker.setClassifier((wordTrackerRef.current as unknown as { clf?: unknown })?.clf ?? null);
    tracker.addClasses(addedClassesRef.current);

    // التوقيت: بنكمّل من آخر توقيت في الحلقة الحية بفرق واضح، وبعدين بنرجّع العدّاد
    // لآخر توقيت استخدمناه — كده مفيش رجوع لورا ولا تصادم
    let ts = nextTs() + 2000;
    const pts: { x: number; y: number }[][] = [];
    for (let i = 0; i < frames.length; i += 1) {
      try {
        const res = lm.detectForVideo(frames[i], ts);
        ts += 100;
        const hand = res?.landmarks?.[0];
        if (hand && hand.length >= 21) {
          const p2 = hand.map((q: { x: number; y: number }) => ({ x: q.x, y: q.y }));
          pts.push(p2);
          tracker.push(p2, 160, 120);
        }
      } catch {
        /* فريم وحش — بنعديه */
      }
      if (i % 3 === 0) setRecState((p) => ({ ...p, analyzed: i + 1 }));
    }
    setRecState((p) => ({ ...p, analyzed: frames.length }));
    tsRef.current = ts + 1000;

    const hit = tracker.tryClassify();
    let word: { ar: string; confidence: number } | null = null;
    if (wordIsConfident(hit)) word = { ar: hit!.ar, confidence: hit!.confidence };

    let letter: string | null = null;
    const fpSet = fpRef.current;
    if (fpSet && pts.length) {
      const votes = new Map<string, number>();
      for (const p2 of pts.slice(-6)) {
        const m = classify(
          p2.map((q) => [q.x, q.y, 0]),
          fpSet,
          {
            W: 160,
            H: 120,
            maxDistance: 4.5,
            personal: personalRef.current,
            personalBoost: 1.35,
            personalOverrideMin: 3,
          },
        );
        if (m) votes.set(m.letter, (votes.get(m.letter) ?? 0) + 1);
      }
      const top = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
      if (top) letter = top[0];
    }

    recBusyRef.current = false;
    setRecState({
      phase: "done",
      captured: frames.length,
      analyzed: frames.length,
      total: frames.length,
      word,
      letter,
      note: pts.length ? `${pts.length} فريم فيه إيد من ${frames.length}` : "ما شفتش إيد في التسجيل — جرّب تاني",
    });
    const f0 = frames[0];
    let bright = -1;
    try {
      const c0 = f0.getContext("2d")?.getImageData(0, 0, f0.width, f0.height);
      if (c0) {
        let sum = 0;
        for (let i = 0; i < c0.data.length; i += 4) sum += c0.data[i] + c0.data[i + 1] + c0.data[i + 2];
        bright = Math.round(sum / (c0.data.length / 4) / 3);
      }
    } catch {
      /* تجاهل */
    }
    (window as any).__signRec = { frames: frames.length, hands: pts.length, word, letter, bright };
  }

  async function startCam(nextFacing: "user" | "environment" = facing) {
    if (!(await ensureModel())) return;
    startWorker();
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
          // بنرسم على ٤٨٠ عرض بالكتير — نفس الشكل بجزء من تكلفة الرسم
          const vw = v.videoWidth || 640;
          const vh = v.videoHeight || 480;
          const w = Math.min(400, vw);
          canvas.width = w;
          canvas.height = Math.round((w * vh) / vw);
        }
      }
      setCamOn(true);
      setFacing(nextFacing);
      smootherRef.current.reset();
      rawRef.current = null;
      drawPosRef.current = null;
      detectCostRef.current = 0;
      detectIntervalRef.current = DETECT_FAST_MS;
      lastDetectAtRef.current = 0;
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
    rawRef.current = null;
    drawPosRef.current = null;
    if (addRecRef.current) {
      addRecRef.current = null;
      setAddProg({ running: false, take: 0, left: 0, word: "" });
      toast.error("اتلغى التسجيل لأن الكاميرا اتقفلت");
    }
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

  useEffect(() => {
    meshModeRef.current = meshMode;
  }, [meshMode]);

  // هل المتصفح بيدعم WASM SIMD؟ (MediaPipe أسرع بكتير معاه، وبدونه بيبقى بطيء جدًا)
  useEffect(() => {
    try {
      const bytes = new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
      ]);
      const ok = WebAssembly.validate(bytes);
      setSimd(ok);
      (window as any).__signSimd = ok;
    } catch {
      setSimd(false);
      (window as any).__signSimd = false;
    }
  }, []);

  // مصنّف كلمات الإشارة — تحميل lazy بعد ما الصفحة تبقى جاهزة
  useEffect(() => {
    let alive = true;
    const t = window.setTimeout(() => {
      void loadWordClassifier().then((clf) => {
        if (!alive) return;
        const tracker = new WordTracker();
        tracker.setClassifier(clf);
        tracker.addClasses(addedClassesRef.current);
        wordTrackerRef.current = tracker;
        (window as any).__signWordsReady = Boolean(clf);
      });
    }, 2500);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, []);

  // الكلمات المتاحة (الداتاسيت + المضافة المعتمدة) — بتتحمّل مع الصفحة
  useEffect(() => {
    void refreshWords();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // بصمات المستخدم الشخصية (IndexedDB على الجهاز)
  useEffect(() => {
    let alive = true;
    void loadPersonal().then((all) => {
      if (!alive) return;
      personalRef.current = all;
      setPersonalCounts(countByLetter(all));
    });
    return () => {
      alive = false;
    };
  }, []);

  // معايير الإيد اللي اتسجلت قبل كده + قائمة إشارات الكلمات
  useEffect(() => {
    try {
      // وضع الرسم بقى «هيكل» رفيع بس — أي قيمة قديمة محفوظة بتتشال
      localStorage.removeItem("mansitk-sign-mesh");
      setMeshMode("skeleton");
    } catch {
      /* التخزين مش متاح */
    }
    try {
      const raw = localStorage.getItem(HAND_PROFILE_KEY);
      if (raw) {
        const p = JSON.parse(raw) as HandProfile;
        if (p && typeof p.palmSize === "number") {
          handProfileRef.current = p;
          setHandProfile(p);
          setCalib({ state: "done", remaining: 0, ok: true });
        }
      }
    } catch {
      /* التخزين مش متاح */
    }
    let alive = true;
    fetch("/sign-words.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: WordSignSet | null) => {
        if (alive && data?.words?.length) {
          wordSignsRef.current = data;
          setWordSigns(data);
        }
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
  // تطبيع الهمزات والألف المقصورة على الحروف المتاحة
  const normalizeLetter = (ch: string) =>
    /[أإآٱ]/.test(ch) ? "ا" : /[ىئ]/.test(ch) ? "ي" : /[ؤ]/.test(ch) ? "و" : /[ة]/.test(ch) ? "ه" : ch;
  const knownLetters = new Set((fp?.letters ?? []).map((l) => l.letter));
  const wordList = wordSigns?.words ?? [];
  const stripWord = (w: string) =>
    w
      .replace(/[أإآٱ]/g, "ا")
      .replace(/[ىئ]/g, "ي")
      .replace(/[ؤ]/g, "و")
      .replace(/[ة]/g, "ه")
      .replace(/[\u064B-\u0652\u0640]/g, "")
      .trim();
  const wordLookup = new Map<string, WordSign>();
  for (const w of wordList) {
    wordLookup.set(w.word, w);
    wordLookup.set(stripWord(w.word), w);
  }
  type Card = { kind: "letter" | "word" | "gap"; ch: string; letter?: string; word?: WordSign };
  const signCards: Card[] = [];
  const words = speakText.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  // بنجرّب الأول عبارة من كلمتين/تلاتة (زي «اسمك إيه») قبل ما نهجّي حرف حرف
  for (let i = 0; i < words.length; ) {
    let hit: WordSign | undefined;
    let used = 1;
    for (let span = Math.min(3, words.length - i); span >= 1; span -= 1) {
      const phrase = words.slice(i, i + span).join(" ");
      const found = wordLookup.get(phrase) ?? wordLookup.get(stripWord(phrase));
      if (found) {
        hit = found;
        used = span;
        break;
      }
    }
    if (hit) {
      signCards.push({ kind: "word", ch: hit.word, word: hit });
      signCards.push({ kind: "gap", ch: "" });
      i += used;
      continue;
    }
    for (const ch of Array.from(words[i])) {
      const norm = normalizeLetter(ch);
      signCards.push({ kind: "letter", ch, letter: knownLetters.has(norm) ? norm : undefined });
    }
    signCards.push({ kind: "gap", ch: "" });
    i += 1;
  }
  const signCount = signCards.filter((c) => c.kind !== "gap").length;
  // إشارة الكلمة اللي بتتكوّن دلوقتي في وضع الكاميرا
  const currentWordSign = word ? (wordLookup.get(word) ?? wordLookup.get(stripWord(word)) ?? null) : null;

  function letterFile(letter: string): string | undefined {
    return LETTER_FILES[letter];
  }

  // خطّافات للفحص الآلي: دوال نقية بس (مفيش أي بيانات)
  useEffect(() => {
    (window as any).__signSuggest = (w: string) => suggestWord(w, (wordSignsRef.current?.words ?? []).map((x) => x.word));
    (window as any).__signWords = () => wordSignsRef.current;
    (window as any).__signCommit = (w: string) => commitWord(w);
    (window as any).__signPending = () => setPendingLetter("ظط");
    (window as any).__signAdd = () => {
      const a = addRecRef.current;
      return {
        rec: a ? { word: a.word, take: a.take, frames: a.frames, okFrames: a.okFrames, pts: a.pts.length, until: a.until } : null,
        cam: camOn,
        light: lightModeRef.current,
        cost: Math.round(detectCostRef.current),
        frames: framesCountRef.current,
      };
    };
    (window as any).__signLight = () => {
      lightModeRef.current = true;
      setLightMode(true);
      stopCam(false);
      return true;
    };
    (window as any).__signShowWord = (key: string) => {
      const meta = wordMeta(key);
      const hit: WordHit = { word: key, ar: meta.ar, file: meta.file, confidence: 0.72, frames: 24, ms: 1.2 };
      wordGuessRef.current = true;
      setWordGuess(hit);
      return hit;
    };
    (window as any).__signClassify = (pts: number[][], W = 1, H = 1) =>
      classify(pts, fpRef.current as FingerprintSet, { W, H, maxDistance: 1e9 });
  }, []);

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
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a
              href="/sign-live"
              className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-primary px-4 font-extrabold text-primary-foreground"
            >
              🤟 افتح الكاميرا الحيّة — وضع الجملة
            </a>
            <a href="/learn-sign" className="inline-flex min-h-11 items-center text-xs font-bold text-primary underline">
              عايز تتعلّم الإشارات؟ ادخل قسم التعلّم ←
            </a>
          </div>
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
                {loadingModel && benchMsg ? <span className="ms-1 text-[10px] font-bold opacity-80">{benchMsg}</span> : null}
                {camOn ? "اقفل الكاميرا" : "شغّل الكاميرا"}
              </Button>
              <Button onClick={() => void flip()} disabled={!camOn} className="min-h-11" variant="secondary">
                <SwitchCamera className="size-4" /> اقلب
              </Button>
            </div>

            {!fp && (
              <p className="mb-2 rounded-xl bg-warning/15 p-2 text-center text-[11px] font-bold text-warning">
                صور الأبجدية لسه بتتحمّل — استنى لحظة
              </p>
            )}
            <div className="mb-2 rounded-2xl border-2 border-primary/30 bg-card p-3 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-primary">تسجيل إشارة (٢٫٥ ثانية)</p>
                <Button
                  size="sm"
                  className="min-h-9"
                  onClick={() => void startRecordSign()}
                  disabled={recState.phase === "recording" || recState.phase === "analyzing"}
                >
                  <Play className="size-4" />
                  {recState.phase === "recording"
                    ? `بيسجّل… ${recState.captured}`
                    : recState.phase === "analyzing"
                      ? `بيفهم… ${recState.analyzed}/${recState.total}`
                      : "سجّل الإشارة"}
                </Button>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                بيشتغل على أي موبايل: بنسجّل الأول وبعدين بنحلّل، فالسرعة مش مشكلة. التحليل بياخد وقت أطول على الأجهزة البطيئة.
              </p>
              {recState.phase === "analyzing" && (
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-[width] duration-150"
                    style={{ width: `${recState.total ? Math.round((recState.analyzed / recState.total) * 100) : 0}%` }}
                  />
                </div>
              )}
              {recState.phase === "done" && (
                <div className="mt-2 rounded-xl bg-muted/40 p-2">
                  {recState.word ? (
                    <p dir="rtl" className="text-sm font-bold">
                      الكلمة: <b className="text-primary">{recState.word.ar}</b> · ثقة {Math.round(recState.word.confidence * 100)}%
                    </p>
                  ) : null}
                  {recState.letter ? (
                    <p dir="rtl" className="text-sm font-bold">
                      أقرب حرف: <b>{recState.letter}</b>
                    </p>
                  ) : null}
                  <p className="mt-1 text-[10px] text-muted-foreground">{recState.note}</p>
                </div>
              )}
            </div>

            {lightMode && (
              <div className="mb-2 rounded-2xl border-2 border-warning/40 bg-warning/10 p-3">
                <p className="text-sm font-bold text-warning">الكاميرا مقفولة على الجهاز ده</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  التحليل بياخد أكتر من ١٥٠ مللي على جهازك، فالشاشة بتتجمّد ومش مفيد. التعلّم والصور شغالين عادي.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    className="min-h-9"
                    onClick={() => {
                      lightModeRef.current = false;
                      setLightMode(false);
                      framesCountRef.current = 0;
                      detectCostRef.current = 0;
                      void startCam();
                    }}
                  >
                    جرّب الكاميرا تاني
                  </Button>
                  <a
                    href="/learn-sign"
                    className="inline-flex min-h-9 items-center rounded-xl bg-card px-3 text-xs font-bold text-foreground"
                  >
                    التعلّم والصور
                  </a>
                </div>
              </div>
            )}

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
              {camOn && (
                <div className="absolute bottom-2 left-2 flex flex-wrap gap-1">
                  <span className="rounded-full bg-black/70 px-2 py-1 text-[10px] font-bold text-white">FPS {drawFps}</span>
                  <span className="rounded-full bg-black/70 px-2 py-1 text-[10px] font-bold text-white">
                    تحليل {rate.fps}/ث · {detectMs}ms
                  </span>
                  {delegate && (
                    <button
                      type="button"
                      onClick={() => void switchDelegate(delegate === "GPU" ? "CPU" : "GPU")}
                      className={`rounded-full px-2 py-1 text-[10px] font-bold text-white ${delegate === "GPU" ? "bg-emerald-600/80" : "bg-amber-600/80"}`}
                    >
                      {delegate}
                      {delegate === "CPU" ? (simd ? "·SIMD" : "·بدون SIMD") : ""} ⇄
                    </button>
                  )}
                  {handProfile ? <span className="rounded-full bg-black/60 px-2 py-1 text-[10px] font-bold text-white">مسجّل ✓</span> : null}
                </div>
              )}
            </div>

            <div className="mb-3 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-success transition-[width] duration-100" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>

            <div className="mb-2 rounded-2xl bg-card p-3 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold">معايرة شخصية ({CALIB_LETTERS.length} حروف · ٥ ثواني لكل حرف)</p>
                <span className="text-[11px] font-bold text-muted-foreground">
                  {calib.state === "running"
                    ? `سجّل حرف «${CALIB_LETTERS[calibLetterRef.current]}» (${calibLetterRef.current + 1}/${CALIB_LETTERS.length})`
                    : Object.keys(personalCounts).length
                      ? `معاير على ${Object.keys(personalCounts).length} حرف ✓`
                      : "لسه معملتش معايرة"}
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-[width] duration-150"
                  style={{
                    width:
                      calib.state === "running"
                        ? `${Math.round((1 - calib.remaining / CALIB_MS) * 100)}%`
                        : Object.keys(personalCounts).length
                          ? "100%"
                          : "0%",
                  }}
                />
              </div>
              <div className="mt-2 flex items-center gap-2">
                <Button size="sm" className="min-h-9" onClick={startCalibration} disabled={!camOn || calib.state === "running"}>
                  <ScanLine className="size-4" />
                  {calib.state === "running" ? "بيسجّل…" : Object.keys(personalCounts).length ? "سجّل تاني" : "سجّل إيدك"}
                </Button>
                {Object.keys(personalCounts).length > 0 && (
                  <button
                    type="button"
                    className="text-[11px] font-bold text-destructive underline"
                    onClick={() => {
                      void clearPersonal().then(() => {
                        personalRef.current = [];
                        setPersonalCounts({});
                        toast.success("اتمسحت معايرتك الشخصية");
                      });
                    }}
                  >
                    امسح معايرتي
                  </button>
                )}
                {handProfile && (
                  <span className="text-[11px] text-muted-foreground">
                    حجم الكف {Math.round(handProfile.palmSize * 100)}% · ميل {handProfile.angleDeg}° · اهتزاز{" "}
                    {handProfile.jitter.toFixed(3)}
                  </span>
                )}
              </div>
            </div>

            {suggestion && (
              <div className="mb-2 rounded-2xl bg-warning/15 p-3 text-sm shadow-card">
                <p className="font-bold text-warning">في كلمة قريبة من اللي اتكتب — تحب تصحّحها؟</p>
                <p className="mt-1" dir="rtl">
                  اللي اتكتب: <b>{suggestion.typed}</b>
                </p>
                <p dir="rtl">
                  الأقرب: <b>{suggestion.best}</b>
                </p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" className="min-h-9" onClick={applySuggestion}>
                    استبدل
                  </Button>
                  <Button size="sm" variant="outline" className="min-h-9" onClick={() => setSuggestion(null)}>
                    سيبها زي ما هي
                  </Button>
                </div>
              </div>
            )}

            {pendingLetter && (
              <div className="mb-2 rounded-2xl bg-primary/10 p-3 shadow-card">
                <p className="text-sm font-bold">الشكل ده ينفع «ظ» أو «ط» — اختار اللي تقصده:</p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" className="min-h-9 px-5 text-lg" onClick={() => pickPending("ظ")}>
                    ظ
                  </Button>
                  <Button size="sm" className="min-h-9 px-5 text-lg" onClick={() => pickPending("ط")}>
                    ط
                  </Button>
                  <Button size="sm" variant="outline" className="min-h-9" onClick={() => setPendingLetter(null)}>
                    تجاهل
                  </Button>
                </div>
              </div>
            )}

            {currentWordSign && (
              <div className="mb-2 flex flex-col items-center gap-1 rounded-2xl bg-primary/10 p-3 shadow-card">
                <WordVisual word={currentWordSign.word} file={currentWordSign.file} size={96} />
                <p className="text-sm font-extrabold">دي إشارة كلمة: {currentWordSign.word}</p>
                <p className="text-[11px] text-muted-foreground">الكلمة دي بتتعمل بإشارة واحدة مش حرف حرف</p>
              </div>
            )}

            <div className="mb-2 rounded-2xl bg-card p-3 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-muted-foreground">
                  الكلمات المتاحة ({15 + addedWords.length})
                </p>
                <button
                  type="button"
                  className="rounded-xl bg-primary px-3 py-1 text-[11px] font-bold text-primary-foreground"
                  onClick={() => setAddOpen((v) => !v)}
                >
                  {addOpen ? "اقفل" : "أضف إشارة"}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                ١٥ كلمة من الداتاسيت + {addedWords.length} مضافة
                {approvedWords.length ? ` (${approvedWords.length} معتمدة من المنصة)` : ""}
              </p>

              {addOpen && (
                <div className="mt-2 rounded-xl bg-muted/40 p-2">
                  <label className="text-[11px] font-bold text-muted-foreground">الكلمة (عربي)</label>
                  <input
                    value={addWordText}
                    onChange={(e) => setAddWordText(e.target.value)}
                    placeholder="مثال: صباح الخير"
                    disabled={addProg.running}
                    className="mt-1 w-full rounded-lg border border-input bg-background px-2 py-2 text-sm"
                  />
                  <div className="mt-2 flex items-center gap-2">
                    <Button size="sm" className="min-h-9" onClick={startAddWord} disabled={addProg.running || !camOn}>
                      <ScanLine className="size-4" />
                      {addProg.running ? "بيسجّل…" : `سجّل (${ADD_TAKES} مرات)`}
                    </Button>
                    {addProg.running && (
                      <span className="text-[11px] font-bold text-primary">
                        تسجيل {addProg.take}/{ADD_TAKES} · {Math.ceil(addProg.left / 1000)}ث
                      </span>
                    )}
                  </div>
                  {addProg.running && (
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-primary transition-[width] duration-150"
                        style={{ width: `${Math.round((1 - addProg.left / ADD_TAKE_MS) * 100)}%` }}
                      />
                    </div>
                  )}
                  <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
                    كل تسجيل ٥ ثواني. بنرفض التسجيل لو الإيد مش متعرّف عليها في ٨٠٪ من الفريمات. الكلمة بتظهرلك انت بس لحد ما
                    تتوافق (٣ مستخدمين أو الأدمن).
                  </p>
                </div>
              )}
            </div>

            {wordGuess && (
              <div className="mb-2 rounded-2xl border-2 border-primary/40 bg-card p-3 shadow-card">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-primary">كلمة إشارة كاملة</p>
                  <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                    ثقة {Math.round(wordGuess.confidence * 100)}%
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-3">
                  {wordGuess.file ? (
                    <img
                      src={`/sign-words/${wordGuess.file}`}
                      alt={wordGuess.ar}
                      className="size-20 rounded-xl bg-muted object-cover"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <p dir="rtl" className="truncate text-2xl font-extrabold">
                      {wordGuess.ar}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        className="min-h-8"
                        onClick={() => {
                          wordRef.current += wordGuess.ar + " ";
                          setWord(wordRef.current);
                          wordGuessRef.current = false;
                          setWordGuess(null);
                          wordTrackerRef.current?.reset();
                        }}
                      >
                        ضيفها للجملة
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-8"
                        onClick={() => {
                          wordGuessRef.current = false;
                          setWordGuess(null);
                          wordTrackerRef.current?.reset();
                        }}
                      >
                        مش دي؟
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )}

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
              <summary className="cursor-pointer font-bold">الأبجدية والحركات ({fp?.letters.length ?? 0} حرف + {MOTIONS.length} حركة)</summary>
              <div className="mt-2 grid grid-cols-3 gap-2 min-[390px]:grid-cols-4">
                {(fp?.letters ?? []).map((item) => (
                  <div key={item.letter} className="flex flex-col items-center gap-1 rounded-xl bg-muted/30 p-1.5 text-primary">
                    <LetterVisual letter={item.letter} file={LETTER_FILES[item.letter]} size={62} />
                    <span className="text-sm font-extrabold">{item.letter}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 font-bold text-muted-foreground">كلمات بإشارة واحدة:</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {(wordSigns?.words ?? []).map((w) => (
                  <span key={w.word} className="rounded-full bg-muted/40 px-2.5 py-1 text-xs font-bold">
                    {w.word}
                  </span>
                ))}
                {addedWords
                  .filter((w) => !(wordSigns?.words ?? []).some((x) => x.word === w))
                  .map((w) => (
                    <span
                      key={`added-${w}`}
                      className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary"
                    >
                      ＋ {w}
                    </span>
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
                      const next = signCards.findIndex((c, idx) => idx >= i && c.kind !== "gap");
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
              المنصة بتدعم {fp?.letters.length ?? 0} حرف دلوقتي. أي حرف تاني بيظهر رمادي — مش بنخمّن.
            </p>
            <div className="grid grid-cols-2 gap-2 min-[390px]:grid-cols-3">
              {signCards.map((c, i, all) =>
                c.kind === "gap" ? (
                  <div key={i} className="col-span-full h-1" />
                ) : (
                  <div
                    key={i}
                    className={`flex flex-col items-center gap-1 rounded-2xl p-2 shadow-card ${playing === i ? "bg-primary/20 ring-2 ring-primary" : "bg-card"}`}
                  >
                    <span className="text-[11px] font-bold text-muted-foreground">
                      {all.slice(0, i).filter((x) => x.kind !== "gap").length + 1}
                    </span>
                    {c.kind === "word" && c.word ? (
                      <>
                        <WordVisual word={c.word.word} file={c.word.file} size={88} />
                        <span className="text-lg font-extrabold">{c.word.word}</span>
                        <span className="text-[10px] font-bold text-primary">دي إشارة كلمة واحدة</span>
                      </>
                    ) : c.letter ? (
                      <>
                        <LetterVisual letter={c.letter} file={letterFile(c.letter)} size={88} />
                        <span className="text-lg font-extrabold">{c.letter}</span>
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
          {wordSigns?.source ? (
            <>
              إشارات الكلمات من <b>{wordSigns.source}</b> — ترخيص {wordSigns.license || "CC0"}، ومفيش شرط إسناد لكن بنذكر المصدر.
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
