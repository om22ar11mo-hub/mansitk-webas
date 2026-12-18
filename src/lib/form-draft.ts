/**
 * مسودات الفورم: أي حاجة المستخدم كتبها بتتحفظ على جهازه أول بأول،
 * فلو عمل refresh أو رجع للصفحة بيلاقي اللي كتبه.
 *
 * قواعد:
 * - كلمات السر مبتتحفظش أبدًا (بتتخطى بالاسم في skip).
 * - المسودة بتنتهي صلاحيتها بعد ٢٤ ساعة.
 * - بعد الإرسال الناجح بنمسح المسودة.
 */
import { useEffect, useRef } from "react";

const PREFIX = "mansitk_draft_v1:";
const TTL = 24 * 60 * 60 * 1000;

type Stored<T> = { savedAt: number; data: Partial<T> };

function keyOf(key: string) {
  return PREFIX + key;
}

export function readDraft<T extends object>(key: string, skip: string[] = []): Partial<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(keyOf(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Stored<T>;
    if (!parsed || typeof parsed.savedAt !== "number") return null;
    if (Date.now() - parsed.savedAt > TTL) {
      window.localStorage.removeItem(keyOf(key));
      return null;
    }
    const data = { ...(parsed.data ?? {}) } as Record<string, unknown>;
    for (const s of skip) delete data[s];
    return data as Partial<T>;
  } catch {
    return null;
  }
}

export function saveDraft<T extends object>(key: string, values: T, skip: string[] = []) {
  if (typeof window === "undefined") return;
  try {
    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(values)) {
      if (skip.includes(k)) continue;
      if (v === undefined || v === null || v === "") continue;
      data[k] = v;
    }
    if (Object.keys(data).length === 0) {
      window.localStorage.removeItem(keyOf(key));
      return;
    }
    window.localStorage.setItem(keyOf(key), JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    /* المساحة اتملّت — مش مشكلة */
  }
}

export function clearDraft(key: string) {
  try {
    window.localStorage.removeItem(keyOf(key));
  } catch {
    /* ignore */
  }
}

/**
 * بيرجّع المسودة مرة واحدة أول ما الشاشة تفتح، وبيحفظ أي تغيير بعد كده.
 * `skip` أسماء الحقول اللي ممنوع تتخزن (كلمة السر مثلًا).
 */
export function useAutoDraft<T extends object>(
  key: string,
  values: T,
  onRestore: (saved: Partial<T>) => void,
  skip: string[] = [],
) {
  const restored = useRef(false);
  const serialized = JSON.stringify(values);

  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const saved = readDraft<T>(key, skip);
    if (saved && Object.keys(saved).length > 0) onRestore(saved);
    // مرة واحدة بس عند الفتح
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    saveDraft(key, values, skip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);
}

export const DRAFT_TTL_MS = TTL;
