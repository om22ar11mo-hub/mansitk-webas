import { useEffect, useState } from "react";
import { WifiOff, RefreshCw } from "lucide-react";
import { looksLikeChunkError, recoverFromChunkError } from "@/lib/chunk-recovery";

/**
 * صفحة الخطأ العامة: عربي، سبب مفهوم، وزرار واحد.
 * - أوفلاين: «معلش مفيش نت دلوقتي، لازم تتصل بالنت الأول».
 * - أي عطل تاني: «حصلت مشكلة، بنحاول تاني» — من غير كلام إنجليزي ولا أزرار كتير.
 */
export function RouteError({ error, reset }: { error?: unknown; reset?: () => void }) {
  const [offline, setOffline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine === false : false,
  );
  const [busy, setBusy] = useState(false);

  // تعافي تلقائي: لو العطل سببه ملف قديم مش موجود، بنعمل تحديث كامل مرة واحدة
  // (مع تجديد الـservice worker) بدل ما الطالب يشوف صفحة خطأ.
  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    // بنجرّب التحديث الكامل مرة واحدة لأي عطل في الصفحة: في الغالب السبب ملف
    // قديم بعد deploy. لو العطل فضل بعد التحديث، المستخدم بيشوف الرسالة دي.
    const message = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? "");
    void message;
    recoverFromChunkError();
  }, [error]);

  useEffect(() => {
    const sync = () => setOffline(navigator.onLine === false);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  function retry() {
    setBusy(true);
    if (offline) {
      // بنستنى النت يرجع وبعدها بنكمّل لوحدنا
      const done = () => {
        window.removeEventListener("online", done);
        window.location.reload();
      };
      window.addEventListener("online", done);
      setTimeout(() => setBusy(false), 2500);
      return;
    }
    if (reset) reset();
    window.location.reload();
  }

  return (
    <div
      dir="rtl"
      className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6 text-center"
    >
      <div className="flex size-16 items-center justify-center rounded-2xl bg-card shadow-card">
        {offline ? (
          <WifiOff className="size-7 text-muted-foreground" />
        ) : (
          <RefreshCw className="size-7 text-primary" />
        )}
      </div>
      <h1 className="text-lg font-extrabold text-foreground">
        {offline ? "معلش، مفيش نت دلوقتي" : "معلش، حصلت مشكلة في تحميل الصفحة"}
      </h1>
      <p className="max-w-xs text-sm leading-7 text-muted-foreground">
        {offline
          ? "لازم تتصل بالنت الأول عشان نكمّل. الكتب اللي حمّلتها على جهازك بتفتح من غير نت من صفحة «اللي حمّلته»."
          : "مش مشكلة من عندك — بنحاول تاني. دوس الزرار لو الصفحة مفتحتش لوحدها."}
      </p>
      <button
        type="button"
        onClick={retry}
        disabled={busy}
        className="mt-1 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-primary px-6 text-sm font-bold text-primary-foreground disabled:opacity-60"
      >
        {busy ? "بنحاول…" : "جرّب تاني"}
      </button>
    </div>
  );
}
