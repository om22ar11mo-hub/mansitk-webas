/*
 * ArSL word classifier - DTW k-NN against prototype sequences.
 *
 * Works on MediaPipe HandLandmarker output (21 landmarks per hand, normalized x/y in [0,1]).
 * Feed it one hand per frame, in capture order, then call classify().
 *
 *   const clf = new ArSLClassifier(await (await fetch('arsl_words15_dtw.json')).json());
 *   clf.push(landmarks2D);          // landmarks2D = [[x,y], ... 21 points] for one frame
 *   const r = clf.classify();       // {word, distance, confidence, ranking}
 *
 * Normalization (must match the training pipeline):
 *   - subtract the wrist (landmark 0)
 *   - divide by the wrist -> middle-finger-MCP (landmark 9) distance, in pixel units
 *   - rotate in the image plane so wrist -> middle-MCP points to (0,-1)  [set rotate:false to disable]
 *   - resample the sequence to model.frames points (24) by linear interpolation
 */

class ArSLClassifier {
  constructor(model, opts = {}) {
    this.model = model;
    this.rotate = opts.rotate !== undefined ? opts.rotate : true;
    this.frames = model.frames || 24;
    this.dim = model.dim || 42;
    this.classes = model.classes || Object.keys(model.prototypes);
    this.prototypes = model.prototypes;
    // pre-flatten prototypes for speed
    this._flat = [];
    for (const c of this.classes) {
      for (const p of this.prototypes[c] || []) this._flat.push({ cls: c, seq: p });
    }
    this.buf = [];
  }

  reset() { this.buf = []; }

  /** landmarks: [[x,y], ...21] in normalized image coords (0..1). Returns true if accepted. */
  push(landmarks, width, height) {
    const f = ArSLClassifier.normalizeFrame(landmarks, width, height, this.rotate);
    if (f) this.buf.push(f);
    return !!f;
  }

  /** Normalize one frame of 21 (x,y) points to 42 values, or null if degenerate. */
  static normalizeFrame(landmarks, width = 640, height = 360, rotate = true) {
    if (!landmarks || landmarks.length < 21) return null;
    const W = width, H = height;
    const wx = landmarks[0][0] * W, wy = landmarks[0][1] * H;
    const mx = landmarks[9][0] * W, my = landmarks[9][1] * H;
    const scale = Math.hypot(mx - wx, my - wy);
    if (!isFinite(scale) || scale < 4) return null;          // hand too small / collapsed
    const px = new Array(21), py = new Array(21);
    for (let i = 0; i < 21; i++) {
      px[i] = (landmarks[i][0] * W - wx) / scale;
      py[i] = (landmarks[i][1] * H - wy) / scale;
    }
    if (rotate) {
      const vx = px[9], vy = py[9];
      const theta = -Math.PI / 2 - Math.atan2(vy, vx);
      const c = Math.cos(theta), s = Math.sin(theta);
      for (let i = 0; i < 21; i++) {
        const x = px[i] * c + py[i] * s;
        const y = -px[i] * s + py[i] * c;
        px[i] = x; py[i] = y;
      }
    }
    const out = new Float32Array(42);
    for (let i = 0; i < 21; i++) { out[2 * i] = px[i]; out[2 * i + 1] = py[i]; }
    return out;
  }

  /** Linear resample of the buffered frames to `n` frames -> Float32Array(n*42). */
  static resample(frames, n) {
    const T = frames.length, D = frames[0].length;
    if (T === n) {
      const out = new Float32Array(T * D);
      for (let t = 0; t < T; t++) out.set(frames[t], t * D);
      return out;
    }
    const out = new Float32Array(n * D);
    for (let k = 0; k < n; k++) {
      const pos = (T - 1) * (k / (n - 1));
      const i0 = Math.floor(pos), i1 = Math.min(i0 + 1, T - 1), a = pos - i0;
      for (let d = 0; d < D; d++) {
        out[k * D + d] = frames[i0][d] * (1 - a) + frames[i1][d] * a;
      }
    }
    return out;
  }

  /** DTW distance between two flat sequences (same length n), squared-euclid local cost. */
  static dtw(a, b, n, dim) {
    const INF = Infinity;
    let prev = new Float64Array(n).fill(INF);
    let cur = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        let c = 0;
        const oa = i * dim, ob = j * dim;
        for (let d = 0; d < dim; d++) {
          const t = a[oa + d] - b[ob + d];
          c += t * t;
        }
        const m = Math.min(
          j > 0 ? cur[j - 1] : INF,
          i > 0 ? prev[j] : INF,
          i > 0 && j > 0 ? prev[j - 1] : INF
        );
        cur[j] = c + (i === 0 && j === 0 ? 0 : m);
      }
      const tmp = prev; prev = cur; cur = tmp;
    }
    return prev[n - 1] / (2 * n);
  }

  /** Classify the buffered sequence. Returns null if fewer than 3 valid frames. */
  classify(opts = {}) {
    if (this.buf.length < 3) return null;
    const n = this.frames, dim = this.dim;
    const q = ArSLClassifier.resample(this.buf, n);
    const bestPerClass = new Map();
    for (const { cls, seq } of this._flat) {
      const proto = ArSLClassifier._toFlat(seq, n, dim);
      const d = ArSLClassifier.dtw(q, proto, n, dim);
      const cur = bestPerClass.get(cls);
      if (cur === undefined || d < cur) bestPerClass.set(cls, d);
    }
    const ranked = [...bestPerClass.entries()].sort((x, y) => x[1] - y[1]);
    const [word, d1] = ranked[0];
    const d2 = ranked.length > 1 ? ranked[1][1] : d1 * 2;
    // confidence: softmax over negative per-class distances, temperature from the spread
    // confidence = relative margin between the best and the runner-up class (0..1)
    const confidence = d2 > 0 ? Math.max(0, Math.min(1, (d2 - d1) / d2)) : 0;
    return {
      word,
      distance: d1,
      confidence,
      margin: d2 > 0 ? (d2 - d1) / d2 : 0,
      ranking: ranked.slice(0, 5).map(([w, d]) => ({ word: w, distance: d })),
      frames_used: this.buf.length,
    };
  }

  static _toFlat(seq, n, dim) {
    const flat = new Float32Array(n * dim);
    const T = seq.length;
    for (let t = 0; t < T; t++) flat.set(seq[t], t * dim);
    return flat;
  }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { ArSLClassifier };

export { ArSLClassifier };
