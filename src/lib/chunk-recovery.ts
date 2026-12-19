/**
 * تعافي تلقائي من «chunk قديم»: بعد أي deploy بتتغيّر أسماء ملفات الـJS،
 * فالجلسة القديمة اللي لسه فاتحة تحاول تحمّل ملف مش موجود → 404.
 * بدل ما نرمي صفحة خطأ، بنعمل تحديث كامل مرة واحدة (وبنجدد الـservice worker قبله).
 */
const KEY = "mansitk_chunk_recover_v1";
const COOLDOWN_MS = 15_000;

export function looksLikeChunkError(text: string): boolean {
  return /dynamically imported module|Importing a module script failed|Loading chunk|Unable to preload CSS|Failed to fetch dynamically/i.test(
    text,
  );
}

export function recoverFromChunkError(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(KEY) ?? 0) || 0;
  } catch {
    last = 0;
  }
  const now = Date.now();
  if (now - last < COOLDOWN_MS) return false;
  try {
    sessionStorage.setItem(KEY, String(now));
  } catch {
    /* ignore */
  }
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    console.log("[recover] reloading after chunk error");
    window.location.reload();
  };
  try {
    if (navigator.serviceWorker?.getRegistration) {
      // بنجدّد الـservice worker الأول (عشان النسخة الجديدة)، وبعدها تحديث كامل.
      // ولو التجديد اتأخر أكتر من ١.٥ ثانية بنعمل التحديث على طول.
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => reg?.update())
        .catch(() => undefined)
        .finally(() => setTimeout(go, 120));
      setTimeout(go, 1500);
      return true;
    }
  } catch {
    /* reload مباشرة */
  }
  go();
  return true;
}

export function installChunkRecovery(): void {
  if (typeof window === "undefined") return;
  // Vite بيبعت الحدث ده لما تحميل ملف (preload) يفشل
  window.addEventListener("vite:preloadError", (event) => {
    event.preventDefault();
    recoverFromChunkError();
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = (event as PromiseRejectionEvent).reason as { message?: string } | string | undefined;
    const text = typeof reason === "string" ? reason : String(reason?.message ?? "");
    if (looksLikeChunkError(text)) recoverFromChunkError();
  });
  window.addEventListener("error", (event) => {
    const text = String((event as ErrorEvent).message ?? "");
    if (looksLikeChunkError(text)) recoverFromChunkError();
  });
}
