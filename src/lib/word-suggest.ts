// تصحيح الكلمة اللي اتكتبت بالإشارة: أقرب كلمة معروفة (مسافة تحرير).
// الهدف مش تخمين جامد — لو المسافة بعيدة بنسيب كلام المستخدم زي ما هو.

export const COMMON_WORDS = [
  "أنا", "انت", "إنت", "هو", "هي", "احنا", "هم", "عايز", "عاوز", "محتاج", "بحبك", "بحب", "حب",
  "شكرا", "شكرًا", "تمام", "ماشي", "حاضر", "خلاص", "يلا", "معلش", "استنى", "لأ", "أيوه", "ايوه",
  "سلام", "أهلا", "اهلا", "صباح", "الخير", "مساء", "النور", "بخير", "الحمد", "لله", "ازيك", "إزيك",
  "اسمي", "اسمك", "ايه", "إيه", "ليه", "فين", "امتى", "إمتى", "كام", "ازاي", "إزاي", "مين",
  "الكتاب", "كتاب", "المدرسة", "مدرسة", "الدرس", "درس", "الامتحان", "امتحان", "الواجب", "واجب",
  "المدرس", "مدرس", "الطالب", "طالب", "مذاكرة", "مذاكر", "امس", "النهارده", "بكرة", "بكره",
  "مايه", "أكل", "اكل", "شرب", "بيت", "البيت", "بابا", "ماما", "أخويا", "اخويا", "أختي", "اختي",
  "صاحبي", "صحبي", "كبير", "صغير", "حلو", "وحش", "سعيد", "زعلان", "تعبان", "كويس", "أوي", "اوي",
  "عايزة", "ممكن", "لو", "سمحت", "بليز", "لا", "نعم", "أكيد", "اكيد", "مش", "عرف",
];

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array(n + 1).fill(0).map((_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[n];
}

export type Suggestion = { typed: string; best: string; distance: number };

// لو الكلمة مش معروفة، بنرجّع أقرب واحدة بشرط إنها قريبة فعلًا (حرف أو حرفين على الأكثر).
export function suggestWord(typed: string, extra: string[] = []): Suggestion | null {
  const word = typed.trim();
  if (word.length < 2) return null;
  const dict = new Set([...COMMON_WORDS, ...extra].filter(Boolean));
  if (dict.has(word)) return null;
  const limit = word.length >= 5 ? 2 : 1;
  let best: Suggestion | null = null;
  for (const cand of dict) {
    if (Math.abs(cand.length - word.length) > limit) continue;
    const d = levenshtein(word, cand);
    if (d > 0 && d <= limit && (!best || d < best.distance)) best = { typed: word, best: cand, distance: d };
  }
  return best;
}
