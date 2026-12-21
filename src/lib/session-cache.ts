/**
 * آخر جلسة معروفة على الجهاز. لما النت يقطع، supabase بيرجّع جلسة فاضية
 * (لأنه بيحاول يجدّد التوكن على الشبكة)، فبنجيب الجلسة المحفوظة على طول
 * عشان المستخدم المسجّل يفضل مسجّل وهو أوفلاين.
 */
const KEY = "sb-smpgmphafkkaowdjwagn-auth-token";

export type CachedSession = {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  user?: { id: string; email?: string | null };
};

export function isOffline(): boolean {
  try {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  } catch {
    return false;
  }
}

export function readCachedSession(): CachedSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const session = parsed?.session ?? parsed;
    if (session && session.user?.id && session.access_token) return session as CachedSession;
    return null;
  } catch {
    return null;
  }
}

export function hasCachedSession(): boolean {
  return readCachedSession() !== null;
}

/** آخر كتاب فتحه المستخدم — بيفتح على طول وهو أوفلاين. */
export function readLastBook(): { id: string; title?: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem("mansitk_last_book");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.id ? (parsed as { id: string; title?: string }) : null;
  } catch {
    return null;
  }
}
