/**
 * بيربط أسماء الكتب اللي المساعد الذكي بيذكرها بصفحة الكتاب نفسها.
 * المساعد بيكتب الاسم جوه علامتين: [[book:اسم الكتاب]]، وهنا بنحوّله للينك.
 */
export type BookLinkTarget = { id: string; slug: string | null; grade: string | null };

let byTitle = new Map<string, BookLinkTarget>();

/** توحيد الاسم عشان المطابقة تشتغل مع الهمزات والمسافات والتشكيل. */
export function normalizeTitle(title: string): string {
  return title
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "") // تشكيل وتطويل
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[«»"'’“”]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function setBookLinks(books: { id: string; title: string; slug?: string | null; grade?: string | null }[]) {
  const next = new Map<string, BookLinkTarget>();
  for (const book of books) {
    if (!book?.title || !book?.id) continue;
    const key = normalizeTitle(book.title);
    if (!key) continue;
    const existing = next.get(key);
    // لو الاسم مكرر، بنفضّل نسخة الصف الأعلى (الأشمل)
    if (!existing) next.set(key, { id: book.id, slug: book.slug ?? null, grade: book.grade ?? null });
  }
  byTitle = next;
}

export function findBookLink(title: string): BookLinkTarget | null {
  const key = normalizeTitle(title);
  if (!key) return null;
  const direct = byTitle.get(key);
  if (direct) return direct;
  // مطابقة مرنة: الاسم جوه النص أو النص جوه الاسم
  for (const [candidate, target] of byTitle) {
    if (candidate.length >= 6 && (candidate.includes(key) || key.includes(candidate))) return target;
  }
  return null;
}

export const BOOK_MARKER = /\[\[book:([^\]]+)\]\]/g;
