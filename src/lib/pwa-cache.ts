/**
 * بيطلب من الـservice worker يخزّن ملفات التطبيق اللي الصفحة حملتها فعلاً،
 * عشان الصفحات والكتب المحفوظة تفتح من غير نت حتى لو الملفات اتحمّلت بعد التثبيت.
 */
export function cacheLoadedAssets(extra: string[] = []) {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const fromPerformance = performance
      .getEntriesByType("resource")
      .map((e) => e.name)
      .filter((u) => u.includes("/assets/") || u.includes("/fonts/") || u.includes("pdf.worker"))
      .map((u) => {
        try {
          const parsed = new URL(u);
          return parsed.origin === location.origin ? parsed.pathname : "";
        } catch {
          return "";
        }
      });
    const urls = [...new Set([...fromPerformance, ...extra].filter(Boolean))];
    if (urls.length === 0) return;
    void navigator.serviceWorker.ready
      .then((reg) => reg.active?.postMessage({ type: "CACHE_URLS", urls }))
      .catch(() => undefined);
  } catch {
    /* مش مشكلة */
  }
}
