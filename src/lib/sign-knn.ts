// مقارنة إيد المستخدم ببصمات حقيقية (٢١ نقطة) لأبجدية الإشارة العربية.
// التطبيع: المعصم في المركز، تدوير بحيث اتجاه الكف لفوق، ومقياس = طول الكف —
// عشان المقارنة متتأثرش بميل الإيد ولا بعدها عن الكاميرا.
// البصمة ممكن يكون لها أكتر من عيّنة (variants) لنفس الحرف: كل ما العيّنات أكتر، التصنيف أدق.
export type Pt2 = { x: number; y: number };
export type Fingerprint = { letter: string; file?: string; pts: number[][]; variants?: number[][][] };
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

export type Match = {
  letter: string;
  file?: string;
  distance: number;
  confidence: number;
  runnerUp?: { letter: string; distance: number };
  samples: number;
};

// كل عيّنة للحرف بتتحسب، وبناخد أقرب عيّنة لكل حرف، وبعدها بنرتب الحروف.
export function rankLetters(pts: number[][], set: FingerprintSet): { letter: string; file?: string; distance: number; samples: number }[] {
  if (!set?.letters?.length) return [];
  const cur = normalize(pts);
  const perLetter = new Map<string, { letter: string; file?: string; distance: number; samples: number }>();
  for (const f of set.letters) {
    const all = [f.pts, ...(f.variants ?? [])].filter((p) => Array.isArray(p) && p.length >= 21);
    for (const sample of all) {
      const d = distance(cur, normalize(sample));
      const prev = perLetter.get(f.letter);
      if (!prev) perLetter.set(f.letter, { letter: f.letter, file: f.file, distance: d, samples: all.length });
      else {
        prev.distance = Math.min(prev.distance, d);
        prev.samples = all.length;
        if (!prev.file) prev.file = f.file;
      }
    }
  }
  return [...perLetter.values()].sort((a, b) => a.distance - b.distance);
}

// k-NN: بنجيب أقرب حرف، والثقة من قربه ومن الفرق بينه وبين اللي بعده
export function classify(pts: number[][], set: FingerprintSet, maxDistance = 0.42): Match | null {
  const scored = rankLetters(pts, set);
  const best = scored[0];
  if (!best || best.distance > maxDistance) return null;
  const second = scored[1];
  const gap = second ? Math.max(0, second.distance - best.distance) : 0.2;
  const confidence = Math.round(
    Math.max(0, Math.min(100, (1 - best.distance / maxDistance) * 60 + Math.min(gap, 0.3) * 130)),
  );
  return {
    letter: best.letter,
    file: best.file,
    distance: best.distance,
    confidence,
    runnerUp: second ? { letter: second.letter, distance: second.distance } : undefined,
    samples: best.samples,
  };
}
