// تنعيم One Euro: بيقلّل الرعشة وقت الثبات، وبيسمح بالحركة السريعة من غير تأخير.
// المرجع: Casiez, Roussel & Vogel (2012) — 1€ filter.
export type Pt3 = { x: number; y: number; z?: number };

class LowPass {
  private y: number | null = null;
  filter(x: number, alpha: number): number {
    this.y = this.y === null ? x : alpha * x + (1 - alpha) * this.y;
    return this.y;
  }
  get value(): number | null {
    return this.y;
  }
  reset(): void {
    this.y = null;
  }
}

class OneEuro {
  private x = new LowPass();
  private dx = new LowPass();
  private tPrev = 0;
  constructor(
    private minCutoff = 1.2,
    private beta = 0.04,
    private dCutoff = 1.0,
  ) {}

  private alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(value: number, tMs: number): number {
    if (this.x.value === null) {
      this.tPrev = tMs;
      this.dx.filter(0, 1);
      return this.x.filter(value, 1);
    }
    const dt = Math.max(1 / 240, Math.min(0.25, (tMs - this.tPrev) / 1000));
    this.tPrev = tMs;
    const prev = this.x.value ?? value;
    const dValue = (value - prev) / dt;
    const edValue = this.dx.filter(dValue, this.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edValue);
    return this.x.filter(value, this.alpha(cutoff, dt));
  }

  reset(): void {
    this.x.reset();
    this.dx.reset();
    this.tPrev = 0;
  }
}

// منعّم لكل نقطة من الـ٢١ نقطة (x وy) — بيدي هيكل ناعم بيتبع الإيد بدقة
export class HandSmoother {
  private fx: OneEuro[] = [];
  private fy: OneEuro[] = [];

  constructor(minCutoff = 1.2, beta = 0.04) {
    for (let i = 0; i < 21; i += 1) {
      this.fx.push(new OneEuro(minCutoff, beta));
      this.fy.push(new OneEuro(minCutoff, beta));
    }
  }

  smooth(pts: Pt3[], tMs: number): Pt3[] {
    if (pts.length !== 21) return pts;
    return pts.map((p, i) => ({
      x: this.fx[i].filter(p.x, tMs),
      y: this.fy[i].filter(p.y, tMs),
      z: p.z,
    }));
  }

  reset(): void {
    this.fx.forEach((f) => f.reset());
    this.fy.forEach((f) => f.reset());
  }
}

// قياس اهتزاز الإيد (للـcalibration): انحراف معياري لمتوسط حركة النقاط
export function jitterScore(samples: Pt3[][]): number {
  if (samples.length < 3) return 0;
  const n = 21;
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    const xs = samples.map((s) => s[i]?.x ?? 0);
    const ys = samples.map((s) => s[i]?.y ?? 0);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const vx = xs.reduce((a, b) => a + (b - mx) ** 2, 0) / xs.length;
    const vy = ys.reduce((a, b) => a + (b - my) ** 2, 0) / ys.length;
    sum += Math.sqrt(vx + vy);
  }
  return sum / n;
}
