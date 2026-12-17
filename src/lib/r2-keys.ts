// تحقق مركزي من مفاتيح R2.
// السبب: `new URL()` بيحسم `..` في المسار، فمفتاح زي
// ai/<uid>/../../book.pdf بيتحول لـ /books/book.pdf وقت التوقيع —
// يعني أي طالب يقدر يوصل لأي object في البكت. الفحص لازم يكون
// سيجمنت سيجمنت قبل أي توقيع أو رفع أو حذف.
const FORBIDDEN = /[\u0000-\u001f\u007f\\]/;

export function assertSafeObjectKey(key: string): string {
  if (
    typeof key !== "string" ||
    key.length === 0 ||
    key.length > 1024 ||
    key.startsWith("/") ||
    FORBIDDEN.test(key)
  ) {
    throw new Error("مفتاح الملف غير صالح");
  }
  // أي ترميز للمسار أو للنقطة مرفوض صراحةً قبل التطبيع.
  if (/%2e|%2f|%5c/i.test(key)) throw new Error("مفتاح الملف غير صالح");
  for (const seg of key.split("/")) {
    if (seg === "" || seg === "." || seg === "..") throw new Error("مفتاح الملف غير صالح");
  }
  return key;
}

// مفتاح مرفقات المساعد الذكي: ai/<userId>/<file> بالظبط، ومفيش أي خروج عن البادئة.
export function assertOwnAiKey(key: string, userId: string): string {
  assertSafeObjectKey(key);
  const parts = key.split("/");
  if (parts.length !== 3 || parts[0] !== "ai" || parts[1] !== userId) {
    throw new Error("الملف مش بتاعك");
  }
  return key;
}
