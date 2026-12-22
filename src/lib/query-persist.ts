/**
 * حفظ آخر نسخة من بيانات الشاشات على الجهاز، عشان لوحة التحكم (وصفحات تانية)
 * تفتح من غير نت وتوريك آخر حاجة وصلت — عرض للقراءة بس.
 *
 * قواعد ثابتة:
 * - ممنوع نحفظ أي حاجة حساسة: لينكات استرجاع كلمة السر، التوكنات، أي رد فيه بيانات دخول.
 * - اللي بيتحفظ هو نفس البيانات العادية اللي الشاشة بتعرضها.
 */
import type { QueryClient } from "@tanstack/react-query";

const PREFIX = "mansitk_qcache_v1:";
const MAX_ENTRY_BYTES = 350_000; // منحفظش ردود ضخمة
// ملاحظة: استعلام الكتاب فيه لينك R2 موقّع قصير الأجل — لو اتخزن على الجهاز
// بيتفتح بعد كده بلينك منتهي (Request hasExpired)، فممنوع يتخزن.
const BLOCKED = /reset|password|recovery|secret|token|credential|\[\"book\"|platformFile|signed/i;

function keyId(queryKey: readonly unknown[]): string {
  return PREFIX + JSON.stringify(queryKey);
}

function isAllowed(queryKey: readonly unknown[]): boolean {
  return !BLOCKED.test(JSON.stringify(queryKey));
}

/** بيرجّع آخر نسخة محفوظة للبيانات دي، أو undefined. */
export function readCachedQuery<T>(queryKey: readonly unknown[]): T | undefined {
  if (typeof window === "undefined" || !isAllowed(queryKey)) return undefined;
  try {
    const raw = window.localStorage.getItem(keyId(queryKey));
    if (!raw) return undefined;
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

const INDEX_KEY = PREFIX + "__index";

function readIndex(): string[] {
  try {
    const raw = window.localStorage.getItem(INDEX_KEY);
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(arr) ? (arr as string[]) : [];
  } catch {
    return [];
  }
}

function writeIndex(keys: string[]) {
  try {
    window.localStorage.setItem(INDEX_KEY, JSON.stringify(keys.slice(-300)));
  } catch {
    /* ignore */
  }
}

function saveCachedQuery(queryKey: readonly unknown[], data: unknown) {
  if (typeof window === "undefined" || !isAllowed(queryKey)) return;
  try {
    const raw = JSON.stringify(data);
    if (raw.length > MAX_ENTRY_BYTES) return;
    const id = keyId(queryKey);
    window.localStorage.setItem(id, raw);
    const index = readIndex();
    if (!index.includes(id)) writeIndex([...index, id]);
  } catch {
    // المساحة اتملّت — مش مشكلة، الشاشة هتشتغل من الشبكة
  }
}

/** بيبدأ يحفظ كل نتيجة ناجحة، ويرجّع دالة للإلغاء. */
export function attachQueryPersistence(qc: QueryClient): () => void {
  return qc.getQueryCache().subscribe((event) => {
    if (!event || event.type !== "updated") return;
    const query = event.query;
    if (query.state.status !== "success") return;
    if (query.state.data === undefined) return;
    saveCachedQuery(query.queryKey, query.state.data);
  });
}

/** بيرجّع كل النسخ المحفوظة للكاش قبل ما الشاشات تطلب من الشبكة. */
export function hydrateAllQueries(qc: QueryClient) {
  if (typeof window === "undefined") return;
  for (const id of readIndex()) {
    if (!id.startsWith(PREFIX) || id === INDEX_KEY) continue;
    try {
      const raw = window.localStorage.getItem(id);
      if (!raw) continue;
      const queryKey = JSON.parse(id.slice(PREFIX.length)) as unknown[];
      if (!isAllowed(queryKey)) continue;
      qc.setQueryData(queryKey, JSON.parse(raw));
    } catch {
      /* عنصر تالف — بنتجاهله */
    }
  }
}

/** وقت آخر حفظ لنسخة معيّنة (للعرض في الشاشة). */
export function cachedQueryTime(queryKey: readonly unknown[]): number | null {
  if (typeof window === "undefined" || !isAllowed(queryKey)) return null;
  try {
    return window.localStorage.getItem(keyId(queryKey)) ? Date.now() : null;
  } catch {
    return null;
  }
}
