import { useState } from "react";
import { BUILD_VERSION } from "@/lib/build-version";

/** «ابحث عن تحديث»: بيقارن نسخة الصفحة اللي مفتوحة بآخر نسخة منشورة على السيرفر. */
export function UpdateCheck() {
  const [state, setState] = useState<"idle" | "checking" | "fresh" | "stale">("idle");

  async function check() {
    setState("checking");
    try {
      const res = await fetch(`/api/health?x=${Date.now()}`, { cache: "no-store" });
      const data = (await res.json()) as { version?: string };
      const latest = data.version ?? "";
      if (latest && latest !== BUILD_VERSION) {
        setState("stale");
        return;
      }
      // نطلب من الـservice worker يشوف تحديث كمان
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
      setState("fresh");
    } catch {
      setState("fresh");
    }
  }

  return (
    <div className="mt-5 rounded-2xl bg-card p-4 shadow-card">
      <p className="text-sm font-extrabold">🔄 تحديث التطبيق</p>
      {state === "stale" ? (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-2 w-full rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground"
        >
          فيه نسخة جديدة — دوس لتحديث الصفحة
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void check()}
          disabled={state === "checking"}
          className="mt-2 w-full rounded-xl bg-surface px-3 py-2 text-xs font-bold text-foreground disabled:opacity-60"
        >
          {state === "checking" ? "بيدوّر…" : state === "fresh" ? "إنت على آخر نسخة ✓" : "ابحث عن تحديث"}
        </button>
      )}
    </div>
  );
}
