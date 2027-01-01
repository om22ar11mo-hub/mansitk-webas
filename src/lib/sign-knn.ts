// مقارنة إيد المستخدم ببصمات حقيقية (٢١ نقطة) لأبجدية الإشارة العربية.
// الملف بيوصل من /sign-landmarks.json وقت التشغيل — تبديل البصمات = تبديل ملف واحد بس.
// التطبيع بالحرف زي ما مكتوب في مفتاح normalization جوه الملف:
//   ١) (x*W, y*H, z*W)  — إحداثيات بكسل مصحّحة للنسبة
//   ٢) اطرح المعصم (نقطة ٠) من الكل
//   ٣) وسط الكف = متوسط النقط ٥، ٩، ١٣، ١٧
//   ٤) المقياس = |وسط الكف − المعصم|، واقسم عليه الكل
//   ٥) لفّ بأقل دوران 3D يخلّي (وسط الكف − المعصم) = (0,−1,0)
//   ٦) تقريب ٤ خانات
export type Pt3 = [number, number, number];
export type Sample = number[][]; // 21 × [x,y,z]

export type LetterEntry = {
  letter: string;
  translit?: string;
  image?: string;
  images?: string[];
  samples: Sample[];
};

export type FingerprintSet = {
  source?: string;
  license?: string;
  normalization?: Record<string, unknown>;
  letters: LetterEntry[];
};

const PALM = [5, 9, 13, 17];
const r4 = (n: number) => Math.round(n * 10000) / 10000;

function rotateToDown(p: Pt3[]): Pt3[] {
  // المتجه اللي عايزين نودّيه لـ(0,−1,0)
  const cx = PALM.reduce((a, i) => a + p[i][0], 0) / PALM.length;
  const cy = PALM.reduce((a, i) => a + p[i][1], 0) / PALM.length;
  const cz = PALM.reduce((a, i) => a + p[i][2], 0) / PALM.length;
  const ux = cx - p[0][0];
  const uy = cy - p[0][1];
  const uz = cz - p[0][2];
  const len = Math.hypot(ux, uy, uz) || 1e-9;
  const u: Pt3 = [ux / len, uy / len, uz / len];
  const v: Pt3 = [0, -1, 0];
  const dot = Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]));
  if (dot > 0.999999) return p; // خلاص مضبوط
  let axis: Pt3;
  let angle: number;
  if (dot < -0.999999) {
    // معاكس تمامًا: لف ١٨٠° حوالين أي محور عمودي عليه
    const helper: Pt3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    axis = [
      u[1] * helper[2] - u[2] * helper[1],
      u[2] * helper[0] - u[0] * helper[2],
      u[0] * helper[1] - u[1] * helper[0],
    ];
    angle = Math.PI;
  } else {
    // محور = u × v (أقل دوران)
    axis = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    angle = Math.acos(dot);
  }
  const al = Math.hypot(axis[0], axis[1], axis[2]) || 1e-9;
  const ax = axis[0] / al;
  const ay = axis[1] / al;
  const az = axis[2] / al;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  // مصفوفة دوران رودريجيز
  const m = [
    [t * ax * ax + c, t * ax * ay - s * az, t * ax * az + s * ay],
    [t * ax * ay + s * az, t * ay * ay + c, t * ay * az - s * ax],
    [t * ax * az - s * ay, t * ay * az + s * ax, t * az * az + c],
  ];
  return p.map(([x, y, z]) => [
    m[0][0] * x + m[0][1] * y + m[0][2] * z,
    m[1][0] * x + m[1][1] * y + m[1][2] * z,
    m[2][0] * x + m[2][1] * y + m[2][2] * z,
  ]);
}

// نفس تطبيع الملف بالحرف
export function normalizeHand(pts: number[][], W = 1, H = 1): Sample {
  const p: Pt3[] = pts.map((q) => [q[0] * W, q[1] * H, (q[2] ?? 0) * W]);
  const w = p[0];
  const shifted: Pt3[] = p.map(([x, y, z]) => [x - w[0], y - w[1], z - w[2]]);
  const cx = PALM.reduce((a, i) => a + shifted[i][0], 0) / PALM.length;
  const cy = PALM.reduce((a, i) => a + shifted[i][1], 0) / PALM.length;
  const cz = PALM.reduce((a, i) => a + shifted[i][2], 0) / PALM.length;
  const scale = Math.hypot(cx, cy, cz) || 1e-9;
  const scaled: Pt3[] = shifted.map(([x, y, z]) => [x / scale, y / scale, z / scale]);
  const rotated = rotateToDown(scaled);
  return rotated.map(([x, y, z]) => [r4(x), r4(y), r4(z)]);
}

// مرايا: نقلب إشارة x — للید الشمال أو كاميرا معكوسة
export function mirror(s: Sample): Sample {
  return s.map(([x, y, z]) => [-x, y, z]);
}

// مسافة إقليدية على ٦٣ بُعد (٢١ نقطة × ٣) — نفس مقياس الملف
export function distance(a: Sample, b: Sample): number {
  let sum = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    const dx = a[i][0] - b[i][0];
    const dy = a[i][1] - b[i][1];
    const dz = a[i][2] - b[i][2];
    sum += dx * dx + dy * dy + dz * dz;
  }
  return Math.sqrt(sum);
}

// ظ وط شكلهم شبه واحد في الـlandmarks: صنف واحد باسم «ظ / ط»
const MERGE: Record<string, string> = { "ظ": "ظط", "ط": "ظط" };
const CLASS_LABEL: Record<string, string> = { "ظط": "ظ / ط" };

export type Match = {
  letter: string; // الحرف المعروض
  label: string; // اسم الصنف للعرض (ظ / ط لو مدموج)
  distance: number;
  confidence: number;
  runnerUp?: { letter: string; label: string; distance: number };
  samples: number;
  mirrored: boolean;
};

// بصمة شخصية من معايرة المستخدم — وزنها أعلى من الداتاسيت
export type PersonalSample = { letter: string; sample: number[][] };

export type ClassifyOptions = {
  W?: number;
  H?: number;
  maxDistance?: number;
  personal?: PersonalSample[];
  // الوزن: ٣ أصوات = البصمة الشخصية بتفوز لو مسافتها لحد ١.٣٥× مسافة الداتاسيت
  personalBoost?: number;
  // لو الحرف عنده العدد ده من البصمات الشخصية، بيانات الداتاسيت بتتشال للحرف ده
  personalOverrideMin?: number;
};

// تحضير البصمات مرة واحدة: مصفوفات أرقام مسطّحة (٦٣ رقم) عشان المقارنة تبقى سريعة
type Prepared = { label: string; letter: string; samples: number; data: Float32Array[] };
const PREPARED = new WeakMap<FingerprintSet, Prepared[]>();

function flatten(sample: number[][]): Float32Array {
  const out = new Float32Array(63);
  for (let i = 0; i < 21; i += 1) {
    const p = sample[i] ?? [0, 0, 0];
    out[i * 3] = p[0] ?? 0;
    out[i * 3 + 1] = p[1] ?? 0;
    out[i * 3 + 2] = p[2] ?? 0;
  }
  return out;
}

export function prepareSet(set: FingerprintSet): Prepared[] {
  const cached = PREPARED.get(set);
  if (cached) return cached;
  const out: Prepared[] = [];
  for (const entry of set.letters) {
    const cls = MERGE[entry.letter] ?? entry.letter;
    const label = CLASS_LABEL[cls] ?? cls;
    const data: Float32Array[] = [];
    for (const sample of entry.samples ?? []) {
      if (!Array.isArray(sample) || sample.length < 21) continue;
      const f = flatten(sample);
      data.push(f);
      const m = new Float32Array(63);
      for (let i = 0; i < 21; i += 1) {
        m[i * 3] = -f[i * 3];
        m[i * 3 + 1] = f[i * 3 + 1];
        m[i * 3 + 2] = f[i * 3 + 2];
      }
      data.push(m);
    }
    if (!data.length) continue;
    const existing = out.find((p) => p.label === label);
    if (existing) {
      existing.data.push(...data);
      existing.samples += entry.samples?.length ?? 0;
    } else {
      out.push({ label, letter: entry.letter, samples: entry.samples?.length ?? 0, data });
    }
  }
  PREPARED.set(set, out);
  return out;
}

function flatDistance(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < 63; i += 1) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

// k-NN بـ k=1: أقرب عيّنة، وبناخد أقرب مسافة لكل صنف (الأصلي والمرايا)
export function classify(pts: number[][], set: FingerprintSet, opts: ClassifyOptions = {}): Match | null {
  if (!set?.letters?.length) return null;
  const W = opts.W ?? 1;
  const H = opts.H ?? 1;
  const maxDistance = opts.maxDistance ?? 4.5;
  const prepared = prepareSet(set);
  const query = flatten(normalizeHand(pts, W, H));

  const boost = opts.personalBoost ?? 1.35;
  const overrideMin = opts.personalOverrideMin ?? 3;

  // بصمات المستخدم: بنحسب أقرب مسافة لكل حرف من عيّناته هو
  const personalBest = new Map<string, number>();
  for (const pr of opts.personal ?? []) {
    if (!Array.isArray(pr.sample) || pr.sample.length < 21) continue;
    const f = flatten(normalizeHand(pr.sample, W, H));
    const d = flatDistance(query, f);
    const prev = personalBest.get(pr.letter);
    if (prev === undefined || d < prev) personalBest.set(pr.letter, d);
  }
  const personalCount = new Map<string, number>();
  for (const pr of opts.personal ?? []) {
    personalCount.set(pr.letter, (personalCount.get(pr.letter) ?? 0) + 1);
  }
  // الحروف اللي معايرة المستخدم كفت فيها — بتغلب الداتاسيت تمامًا
  const overridden = new Set<string>();
  for (const [letter, n] of personalCount) {
    if (n >= overrideMin) overridden.add(MERGE[letter] ?? letter);
  }

  const ranked = prepared
    .filter((p) => !overridden.has(p.label))
    .map((p) => {
      let best = Infinity;
      for (const sample of p.data) {
        const d = flatDistance(query, sample);
        if (d < best) best = d;
      }
      return { label: p.label, letter: p.letter, samples: p.samples, distance: best };
    })
    .sort((a, b) => a.distance - b.distance);

  // نضيف بصمات المستخدم للمنافسة بوزن أعلى
  for (const [letter, d] of personalBest) {
    const label = CLASS_LABEL[MERGE[letter] ?? letter] ?? letter;
    ranked.push({ label, letter, samples: personalCount.get(letter) ?? 1, distance: d / boost });
  }
  ranked.sort((a, b) => a.distance - b.distance);

  const top = ranked[0];
  if (!top || top.distance > maxDistance) return null;
  const second = ranked[1];
  const gap = second ? Math.max(0, second.distance - top.distance) : maxDistance;

  // الثقة من المسافة والفرق — مش رقم متفائل
  const confDist = Math.max(0, 1 - top.distance / maxDistance);
  const confGap = Math.min(1, gap / Math.max(0.6, top.distance * 0.6));
  const confidence = Math.round(Math.min(90, Math.max(5, 100 * (0.55 * confDist + 0.45 * confGap))));

  return {
    letter: top.label,
    label: top.label,
    distance: top.distance,
    confidence,
    runnerUp: second
      ? { letter: second.letter, label: second.label, distance: second.distance }
      : undefined,
    samples: top.samples,
    mirrored: false,
  };
}

