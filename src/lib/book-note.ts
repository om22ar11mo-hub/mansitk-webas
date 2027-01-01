/**
 * بعض الكتب في الداتابيز حقل note بتاعها فيه ملاحظات شغل داخلية
 * (مصدر الملف، رسالة تيليجرام، تعليمات للمراجع…) — دي مش وصف للطالب،
 * فمش بنعرضها في كروت الكتب ولا في صفحة الكتاب العامة.
 */
const INTERNAL_MARKERS = ["المصدر", "رسالة", "افتح الغلاف", "تأكد", "مراجعة داخلية", "دردشة", "قناة"];

export function isInternalNote(note?: string | null): boolean {
  if (!note) return false;
  const n = note.trim();
  if (!n) return false;
  return INTERNAL_MARKERS.some((m) => n.includes(m));
}

export function studentNote(note?: string | null): string | null {
  if (!note) return null;
  const n = note.trim();
  if (!n || isInternalNote(n)) return null;
  return n;
}
