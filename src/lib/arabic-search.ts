/** بحث عربي ذكي: تطبيع + تشابه تقريبي (trigram) للمكتبة والمراجعات. */

const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/** توحيد الحروف: أ إ آ → ا، ى → ي، ة → ه، ئ → ي، ؤ → و + شيل التشكيل والتطويل. */
export function normalizeArabic(input: string): string {
  return (input || "")
    .replace(DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ئ/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** شيل «ال» البادئة من أول الكلمة (بس لو الكلمة أطول من ٣ حروف). */
export function stripAl(word: string): string {
  if (word.length > 3 && word.startsWith("ال")) return word.slice(2);
  return word;
}

export function normalizeToken(token: string): string {
  return stripAl(normalizeArabic(token));
}

export function tokenize(text: string): string[] {
  return normalizeArabic(text)
    .split(" ")
    .filter(Boolean)
    .map(stripAl)
    .filter((t) => t.length > 1);
}

function trigrams(word: string): Set<string> {
  const padded = ` ${word} `;
  const out = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) out.add(padded.slice(i, i + 3));
  return out;
}

/** مسافة ليفنشتاين (تعديلات حروف) — للغلطات وحرف ناقص/زايد. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[n];
}

/** تشابه Dice على الـtrigrams (٠ لملفي حاجة بعيدة، ١ لتطابق كامل). */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  // جزء من أول الكلمة (زي «استمار» → «استماره») = مطابقة قوية جدًا
  const shorter0 = a.length <= b.length ? a : b;
  const longer0 = a.length <= b.length ? b : a;
  if (shorter0.length >= 3 && longer0.startsWith(shorter0)) {
    return 0.9 + 0.1 * (shorter0.length / longer0.length);
  }
  if (a.includes(b) || b.includes(a)) {
    const shorter = Math.min(a.length, b.length);
    const longer = Math.max(a.length, b.length);
    // الكلمة جوه كلمة تانية: تنقص شوية لو الفرق كبير
    return 0.82 + 0.18 * (shorter / longer);
  }
  // غلطة حرف واحد في كلمة ٤ حروف أو أكتر = قريبة جدًا (حرف ناقص/زايد/مبدّل)
  const dist = editDistance(a, b);
  const shorter = Math.min(a.length, b.length);
  if (shorter >= 4 && dist <= 1) return 0.88;
  if (shorter >= 6 && dist <= 2) return 0.62;

  const A = trigrams(a);
  const B = trigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const g of A) if (B.has(g)) inter++;
  return (2 * inter) / (A.size + B.size);
}

/** أقل تشابه نقبله عشان نتيجة تتحسب «قريبة». */
export const MATCH_THRESHOLD = 0.52;

/** أقل تشابه نقبله في «أقرب النتايج» لما مفيش نتيجة مطابقة خالص. */
export const NEAR_THRESHOLD = 0.3;

/**
 * نتيجة البحث لسطر واحد: ٠ ل١٠٠.
 * بتقارن كلمات البحث بكلمات الحقول، وبتدي وزن أعلى لبداية العنوان.
 */
export function scoreRow(query: string, fields: Array<string | null | undefined>): number {
  const qTokens = tokenize(query);
  if (!qTokens.length) return 0;
  const rowTokens = fields.flatMap((f) => tokenize(f || ""));
  if (!rowTokens.length) return 0;

  let total = 0;
  let weakest = 1;
  for (const qt of qTokens) {
    let best = 0;
    for (const rt of rowTokens) {
      const s = similarity(qt, rt);
      if (s > best) best = s;
      if (best === 1) break;
    }
    total += best;
    if (best < weakest) weakest = best;
  }
  const avg = total / qTokens.length;
  // كل كلمات البحث لقوا حاجة قريبة → السطر ده أنسب من سطر فيه كلمة ضايعة
  return weakest >= 0.5 ? Math.min(1, avg + 0.06) : avg;
}

export type Searchable = {
  title?: string | null;
  subject?: string | null;
  teacher?: string | null;
};

/** هل النتيجة قريبة كفاية؟ */
export function isMatch(query: string, row: Searchable): boolean {
  return scoreRow(query, [row.title, row.subject, row.teacher]) >= MATCH_THRESHOLD;
}

/** ترتيب النتائج: الأقرب الأول، وعند التساوي العنوان اللي بيبدأ بكلمة البحث. */
export function rankByQuery<T extends Searchable>(query: string, rows: T[]): T[] {
  const q = query.trim();
  if (!q) return rows;
  const firstToken = tokenize(q)[0] ?? "";
  return rows
    .map((row) => {
      const score = scoreRow(q, [row.title, row.subject, row.teacher]);
      const titleStarts = firstToken && normalizeArabic(row.title || "").startsWith(firstToken) ? 0.05 : 0;
      return { row, score: score + titleStarts };
    })
    .filter((x) => x.score >= MATCH_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.row);
}


/**
 * لو مفيش نتيجة مطابقة، بترجّع أقرب الحاجات شبه اللي اتكتب (بدل «مفيش نتايج»).
 * rows جاهزة بعد باقي الفلاتر، وبنرجّع أعلى `limit` سطر حسب التشابه.
 */
export function nearestMatches<T>(
  query: string,
  rows: T[],
  fields: (row: T) => Array<string | null | undefined>,
  limit = 12,
): T[] {
  const q = query.trim();
  if (!q) return [];
  const scored = rows
    .map((row) => ({ row, score: scoreRow(q, fields(row)) }))
    .sort((a, b) => b.score - a.score);
  const close = scored.filter((x) => x.score >= NEAR_THRESHOLD);
  // لو مفيش حاجة قريبة خالص، بنعرض أعلى تشابه متاح (بدل «مفيش نتايج» فاضية)
  const pool = close.length ? close : scored.filter((x) => x.score > 0);
  return pool.slice(0, limit).map((x) => x.row);
}
