// التعرّف على الكلمة كحركة كاملة (شكل الإيدين + مسارهم) بـ DTW
export type Hand = { p: number[][]; side?: string };
export type Slot = { s: number[]; x: number; y: number; k: number } | null;
export type Frame = [Slot, Slot];
export type Template = { word: string; seq: Frame[] };
const N = 24;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function toFrame(hands: Hand[], W: number, H: number): Frame {
  const f: Frame = [null, null];
  for (const h of hands) {
    let i = h.side === "Left" ? 0 : 1;
    if (f[i]) i = 1 - i;
    const px = h.p.map(([x, y]) => [x * W, y * H]);
    const [wx, wy] = px[0];
    const k = Math.hypot(px[9][0] - wx, px[9][1] - wy) || 1;
    f[i] = { s: px.flatMap(([x, y]) => [r3((x - wx) / k), r3((y - wy) / k)]), x: wx, y: wy, k };
  }
  return f;
}

// طول ثابت، ومكان الإيد منسوب لمتوسط الحركة وبمقاس الكف (مش مهم واقف فين)
export function normalize(frames: Frame[]): Frame[] {
  const all = frames.flat().filter(Boolean) as NonNullable<Slot>[];
  const avg = (g: (h: NonNullable<Slot>) => number) => all.reduce((a, h) => a + g(h), 0) / (all.length || 1);
  const cx = avg((h) => h.x), cy = avg((h) => h.y), k = avg((h) => h.k) || 1;
  return Array.from({ length: N }, (_, i) => {
    const f = frames[Math.round((i * (frames.length - 1)) / (N - 1))];
    return f.map((h) => h && { s: h.s, x: r3((h.x - cx) / k), y: r3((h.y - cy) / k), k: 1 }) as Frame;
  });
}

function cost(a: Frame, b: Frame) {
  let total = 0, n = 0;
  for (let i = 0; i < 2; i++) {
    const p = a[i], q = b[i];
    if (!p && !q) continue;
    n++;
    if (!p || !q) { total += 1; continue; }
    let d = 0;
    for (let j = 0; j < 42; j++) d += (p.s[j] - q.s[j]) ** 2;
    total += d / 21 + 0.15 * ((p.x - q.x) ** 2 + (p.y - q.y) ** 2);
  }
  return n ? total / n : 0;
}

export function dtw(a: Frame[], b: Frame[]) {
  let prev = new Array(b.length).fill(Infinity);
  for (let i = 0; i < a.length; i++) {
    const cur: number[] = [];
    for (let j = 0; j < b.length; j++) {
      const best = i || j ? Math.min(prev[j], j ? cur[j - 1] : Infinity, j ? prev[j - 1] : Infinity) : 0;
      cur[j] = cost(a[i], b[j]) + best;
    }
    prev = cur;
  }
  return prev[b.length - 1] / Math.max(a.length, b.length);
}

// بيرفض الحركة الغريبة بدل ما يطلع أي كلمة
export function match(seq: Frame[], templates: Template[], limit = 0.3) {
  const best = new Map<string, number>();
  for (const t of templates) best.set(t.word, Math.min(dtw(seq, t.seq), best.get(t.word) ?? Infinity));
  const [a, b] = [...best].sort((x, y) => x[1] - y[1]);
  if (!a || a[1] > limit || (b && a[1] > b[1] * 0.8)) return null;
  return a[0];
}

// بيقطّع الإشارة لوحده: تبدأ لما الإيد تظهر أو تتحرك، وتخلص لما تقف أو تنزل
export class Segmenter {
  private buf: Frame[] = [];
  private last: Frame | null = null;
  private lastT = 0;
  private stillAt = 0;
  private goneAt = 0;
  private locked = false;
  push(f: Frame, t: number): Frame[] | null {
    if (!f[0] && !f[1]) {
      this.goneAt ||= t;
      if (t - this.goneAt < 250) return null;
      this.locked = false;
      this.last = null;
      return this.flush();
    }
    this.goneAt = 0;
    let move = 0;
    f.forEach((h, i) => {
      const o = this.last?.[i];
      if (!h || !o) return;
      let d = Math.hypot(h.x - o.x, h.y - o.y) / h.k;
      for (const j of [8, 16, 24, 32, 40]) d += Math.hypot(h.s[j] - o.s[j], h.s[j + 1] - o.s[j + 1]) / 5;
      move = Math.max(move, d);
    });
    const speed = move / Math.max(0.016, (t - this.lastT) / 1000);
    this.last = f;
    this.lastT = t;
    if (this.locked) {
      if (speed < 2.5) return null;
      this.locked = false;
    }
    this.buf.push(f);
    if (speed > 1.2) this.stillAt = 0;
    else this.stillAt ||= t;
    if ((this.stillAt && t - this.stillAt > 500) || this.buf.length > 90) {
      this.locked = true;
      return this.flush();
    }
    return null;
  }
  private flush() {
    const out = this.buf.length >= 8 ? normalize(this.buf) : null;
    this.buf = [];
    this.stillAt = 0;
    return out;
  }
}

// فلتر الجودة: التسجيلات لازم تشبه بعض، ومتتلخبطش مع كلمة موجودة
export function checkTakes(word: string, takes: Frame[][], others: Template[]): string | null {
  for (let i = 1; i < takes.length; i++)
    if (dtw(takes[0], takes[i]) > 0.3) return "التسجيلات مختلفة عن بعض — سجّل تاني بنفس الحركة";
  const clash = match(takes[0], others.filter((t) => t.word !== word), 0.15);
  return clash ? `الحركة شبه «${clash}» — غيّرها` : null;
}
