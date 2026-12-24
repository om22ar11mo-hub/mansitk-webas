// مقارنة إيد المستخدم ببصمات حقيقية (٢١ نقطة) لأبجدية الإشارة العربية.
// التطبيع: المعصم في المركز، تدوير بحيث اتجاه الكف لفوق، ومقياس = طول الكف —
// عشان المقارنة متتأثرش بميل الإيد ولا بعدها عن الكاميرا.
export type Pt2 = { x: number; y: number };
export type Fingerprint = { letter: string; file?: string; pts: number[][] };
export type FingerprintSet = { source?: string; license?: string; letters: Fingerprint[] };

const WRIST = 0;
const MIDDLE_MCP = 9;

export function normalize(pts: number[][]): Pt2[] {
  const w = { x: pts[WRIST][0], y: pts[WRIST][1] };
  const m = { x: pts[MIDDLE_MCP][0], y: pts[MIDDLE_MCP][1] };
  const dx = m.x - w.x;
  const dy = m.y - w.y;
  const scale = Math.hypot(dx, dy) || 1e-6;
  // زاوية الكف — بنلفّها لفوق
  const ang = Math.atan2(dx, -dy);
  const cos = Math.cos(-ang);
  const sin = Math.sin(-ang);
  return pts.map(([x, y]) => {
    const px = (x - w.x) / scale;
    const py = (y - w.y) / scale;
    return { x: px * cos - py * sin, y: px * sin + py * cos };
  });
}

export function distance(a: Pt2[], b: Pt2[]): number {
  let sum = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    const dx = a[i].x - b[i].x;
    const dy = a[i].y - b[i].y;
    sum += dx * dx + dy * dy;
  }
  return Math.sqrt(sum / n);
}

export type Match = { letter: string; file?: string; distance: number; confidence: number };

// k-NN: بنجيب أقرب بصمة، وبنحسب الثقة من الفرق بين الأولى والتانية
export function classify(pts: number[][], set: FingerprintSet, maxDistance = 0.42): Match | null {
  if (!set?.letters?.length) return null;
  const cur = normalize(pts);
  const scored = set.letters
    .map((f) => ({ letter: f.letter, file: f.file, distance: distance(cur, normalize(f.pts)) }))
    .sort((a, b) => a.distance - b.distance);
  const best = scored[0];
  if (!best || best.distance > maxDistance) return null;
  const second = scored.find((s) => s.letter !== best.letter);
  const gap = second ? Math.max(0, second.distance - best.distance) : 0.2;
  const confidence = Math.round(Math.max(0, Math.min(100, (1 - best.distance / maxDistance) * 60 + Math.min(gap, 0.3) * 130)));
  return { letter: best.letter, file: best.file, distance: best.distance, confidence };
}
