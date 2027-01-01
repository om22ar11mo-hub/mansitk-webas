// مصنّف كلمات الإشارة (DTW k-NN) — بيحمّل الملفين lazy، ومش بيأثر على سرعة صفحة الترجمة.
// الملفات: /arsl_words15_dtw.json (١٥ كلمة × ٤ prototypes × ٢٤ فريم × ٤٢ بُعد)
//          /arsl_words15_classifier.mjs (ArSLClassifier — normalizeFrame/resample/dtw/classify)
export type WordHit = {
  word: string; // الاسم الإنجليزي (مفتاح الداتاسيت)
  ar: string; // العربي من sign-words.json
  file: string; // صورة الكارت
  confidence: number;
  frames: number;
  ms: number;
};

type AnyClf = {
  push: (pts: { x: number; y: number }[], w?: number, h?: number) => boolean;
  classify: () => { word: string; distance: number; confidence: number; frames_used: number } | null;
  reset: () => void;
  buf: unknown[];
};

// خريطة أسماء الداتاسيت للعربي + الصورة
const AR: Record<string, { ar: string; file: string }> = {
  love: { ar: "بحبك", file: "love.webp" },
  thanks: { ar: "شكرًا", file: "thanks.webp" },
  fine: { ar: "تمام", file: "fine.webp" },
  sorry: { ar: "آسف", file: "sorry.webp" },
  help: { ar: "مساعدة", file: "help.webp" },
  howareyou: { ar: "إزيك", file: "howareyou.webp" },
  mother: { ar: "أمي", file: "mother.webp" },
  father: { ar: "أبويا", file: "father.webp" },
  school: { ar: "مدرسة", file: "school.webp" },
  hospital: { ar: "مستشفى", file: "hospital.webp" },
  learn: { ar: "أتعلم", file: "learn.webp" },
  need: { ar: "محتاج", file: "need.webp" },
  where: { ar: "فين", file: "where.webp" },
  club: { ar: "النادي", file: "club.webp" },
  whatisyourname: { ar: "اسمك إيه", file: "whatisyourname.webp" },
};

export function wordMeta(key: string): { ar: string; file: string } {
  return AR[key] ?? { ar: key, file: "" };
}

let clfPromise: Promise<AnyClf | null> | null = null;

export function loadWordClassifier(): Promise<AnyClf | null> {
  if (!clfPromise) {
    clfPromise = (async () => {
      try {
        const [mod, model] = await Promise.all([
          import(/* @vite-ignore */ "/arsl_words15_classifier.mjs"),
          fetch("/arsl_words15_dtw.json").then((r) => (r.ok ? r.json() : null)),
        ]);
        const Cls = (mod as { ArSLClassifier?: new (m: unknown) => AnyClf }).ArSLClassifier;
        if (!Cls || !model) return null;
        return new Cls(model);
      } catch {
        return null;
      }
    })();
  }
  return clfPromise;
}

// متتبّع الحركة: بيحتفظ بآخر ٢٤ فريم، وبيقيس الحركة بالكف نسبة لحجمها.
// القاعدة: متحرك → جرّب الكلمات، ثابت → الحروف زي ما هي.
export const WORD_FRAMES = 24;
const MOTION_MIN = 0.35;

// إضافة أصناف جديدة للمصنّف (كلمات المستخدمين) — نفس المسار بالظبط
export function addWordClasses(clf: AnyClf | null, entries: { word: string; sequences: number[][][] }[]): number {
  if (!clf) return 0;
  const anyClf = clf as unknown as {
    classes: string[];
    prototypes: Record<string, number[][][]>;
    _flat: { cls: string; seq: number[][] }[];
  };
  let added = 0;
  for (const e of entries) {
    if (!e.word || !e.sequences.length) continue;
    if (anyClf.prototypes[e.word]) continue; // موجود بالفعل
    anyClf.prototypes[e.word] = e.sequences;
    anyClf.classes.push(e.word);
    for (const seq of e.sequences) anyClf._flat.push({ cls: e.word, seq });
    added += 1;
  }
  return added;
}

export class WordTracker {
  private clf: AnyClf | null = null;
  private palms: { x: number; y: number; s: number }[] = [];
  private lastHit: WordHit | null = null;

  setClassifier(clf: AnyClf | null) {
    this.clf = clf;
    this.reset();
  }

  addClasses(entries: { word: string; sequences: number[][][] }[]): number {
    return addWordClasses(this.clf, entries);
  }

  get ready() {
    return Boolean(this.clf);
  }

  reset() {
    this.clf?.reset();
    this.palms = [];
    this.lastHit = null;
  }

  push(pts: { x: number; y: number }[], w: number, h: number) {
    if (!this.clf) return;
    const ok = this.clf.push(pts, w, h);
    if (!ok) return;
    const s = Math.hypot(pts[9].x - pts[0].x, pts[9].y - pts[0].y) || 1e-6;
    this.palms.push({ x: pts[9].x, y: pts[9].y, s });
    while (this.palms.length > WORD_FRAMES) {
      this.palms.shift();
      const buf = this.clf.buf as unknown[];
      if (buf.length > WORD_FRAMES) buf.shift();
    }
  }

  // حركة الكف من أول البافر لآخره، مقيسة بوحدات حجم الكف
  motion(): number {
    const p = this.palms;
    if (p.length < 4) return 0;
    const first = p[0];
    const last = p[p.length - 1];
    const scale = (first.s + last.s) / 2 || 1e-6;
    return Math.hypot(last.x - first.x, last.y - first.y) / scale;
  }

  frames(): number {
    return this.palms.length;
  }

  tryClassify(): WordHit | null {
    if (!this.clf) return null;
    if (this.palms.length < 12) return null;
    if (this.motion() < MOTION_MIN) return null;
    const t0 = performance.now();
    const res = this.clf.classify();
    const ms = performance.now() - t0;
    if (!res) return null;
    const meta = AR[res.word] ?? { ar: res.word, file: "" };
    const hit: WordHit = {
      word: res.word,
      ar: meta.ar,
      file: meta.file,
      confidence: res.confidence,
      frames: res.frames_used,
      ms,
    };
    this.lastHit = hit;
    return hit;
  }

  get hit() {
    return this.lastHit;
  }
}

// بناء تسلسل من فريمات خام (نقاط ٢١ بإحداثيات ٠..١) بنفس تطبيع المصنّف بالحرف.
// بنستخدم نفس دوال المصنّف (normalizeFrame/resample) عشان مفيش نسختين من الرياضيات.
export async function buildSequence(
  frames: { x: number; y: number }[][],
  W: number,
  H: number,
): Promise<number[][] | null> {
  const clf = await loadWordClassifier();
  const mod = await import(/* @vite-ignore */ "/arsl_words15_classifier.mjs");
  const C = (mod as { ArSLClassifier?: { normalizeFrame: Function; resample: Function } }).ArSLClassifier;
  if (!C || frames.length < 8) return null;
  const norm: Float32Array[] = [];
  for (const f of frames) {
    // normalizeFrame بياخد [x, y] مش {x, y}
    const arr = f.map((p) => [p.x, p.y]);
    const n = C.normalizeFrame(arr, W, H, true) as Float32Array | null;
    if (n) norm.push(n);
  }
  if (norm.length < 8) return null;
  const flat = C.resample(norm, WORD_FRAMES) as Float32Array;
  const out: number[][] = [];
  for (let t = 0; t < WORD_FRAMES; t += 1) {
    const row: number[] = [];
    for (let d = 0; d < 42; d += 1) row.push(Math.round(flat[t * 42 + d] * 10000) / 10000);
    out.push(row);
  }
  void clf;
  return out;
}

// العتبات اللي الرقم الرسمي بيقولها: ثقة ≥ ٠.٣٥ وفريمات ≥ ١٢
export function wordIsConfident(hit: WordHit | null): boolean {
  return Boolean(hit && hit.confidence >= 0.35 && hit.frames >= 12);
}
