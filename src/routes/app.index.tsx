// صفحة تحميل تطبيق أندرويد: /app
// الهدف: الطالب يشوف حجم الملف وإصداره، ينزّل بضغطة زرار مع مؤشر تقدم،
// ويعرف خطوات التثبيت وإن تحذير «التطبيق مش معروف» طبيعي.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";

const SITE = "https://www.mansitk.workers.dev";
const APK_URL = "/app/mansitk.apk";

export const Route = createFileRoute("/app/")({
  head: () => ({
    meta: [
      { title: "تطبيق منصتك للأندرويد — نزّل وثبّت في دقيقة" },
      {
        name: "description",
        content:
          "نزّل تطبيق منصتك للأندرويد: المكتبة وأبحاث البكالوريا والمساعد الذكي في تطبيق واحد. خطوات التثبيت بالعربي، ومتطلبات أندرويد ٧ وأحدث.",
      },
      { property: "og:title", content: "تطبيق منصتك للأندرويد" },
      { property: "og:description", content: "نزّل التطبيق وثبّته في دقيقة — أندرويد ٧ وأحدث." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE}/app` },
    ],
    links: [{ rel: "canonical", href: `${SITE}/app` }],
  }),
  component: AppPage,
});

const STEPS = [
  {
    n: "١",
    t: "اضغط «نزّل التطبيق» فوق",
    d: "الملف بينزل على تليفونك في مجلد التنزيلات. خد بالك لو النت بطيء — الحجم حوالي ٤٠ ميجا.",
  },
  {
    n: "٢",
    t: "افتح الملف واضغط «تثبيت»",
    d: "لو المتصفح سألك تأكد إنك عايز تفتح الملف، اختار «فتح».",
  },
  {
    n: "٣",
    t: "لو ظهر «التطبيق مش معروف» اختار «تثبيت على أي حال»",
    d: "الرسالة دي بتظهر لأي تطبيق مش نازل من جوجل بلاي، وده طبيعي. اضغط «الإعدادات» ← «السماح من هذا المصدر»، وبعدها ارجع واضغط «تثبيت على أي حال».",
  },
  {
    n: "٤",
    t: "افتح التطبيق وسجّل دخول",
    d: "نفس رقم الموبايل ونفس كلمة السر بتاعة الموقع — مش محتاج حساب جديد.",
  },
];

const FEATURES = [
  { icon: "📚", t: "المكتبة كاملة", d: "كل الكتب والمذكرات بنفس ترتيب الموقع." },
  { icon: "⬇️", t: "تنزيل أوفلاين", d: "نزّل الكتاب مرة واقرأه من غير إنترنت." },
  { icon: "🧠", t: "أبو العريف", d: "المساعد الذكي بتاع المنصة في جيبك." },
  { icon: "🔎", t: "أبحاث البكالوريا", d: "قايمة الأبحاث كلها وملفاتها." },
];

function humanSize(bytes: number) {
  if (!bytes) return "";
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} ميجا`;
}

function AppPage() {
  const [size, setSize] = useState<number>(0);
  const [updatedAt, setUpdatedAt] = useState<string>("");
  const [state, setState] = useState<"idle" | "downloading" | "done" | "error">("idle");
  const [progress, setProgress] = useState(0);

  // حجم الملف وتاريخ آخر تحديث — من نفس مسار التنزيل (طلب بايت واحد)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(APK_URL, { headers: { Range: "bytes=0-0" } });
        const cr = res.headers.get("content-range"); // bytes 0-0/40123456
        const total = cr ? Number(cr.split("/")[1]) : Number(res.headers.get("content-length") || 0);
        const lm = res.headers.get("last-modified");
        if (!alive) return;
        if (Number.isFinite(total) && total > 0) setSize(total);
        if (lm) {
          setUpdatedAt(
            new Date(lm).toLocaleDateString("ar-EG", { day: "2-digit", month: "long", year: "numeric" }),
          );
        }
      } catch {
        /* الحجم مش حرج */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function download() {
    setState("downloading");
    setProgress(0);
    try {
      const res = await fetch(APK_URL);
      if (!res.ok || !res.body) throw new Error("no body");
      const total = Number(res.headers.get("content-length") || size || 0);
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          if (total) setProgress(Math.min(99, Math.round((received / total) * 100)));
        }
      }
      const blob = new Blob(chunks as unknown as BlobPart[], {
        type: "application/vnd.android.package-archive",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "mansitk.apk";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setProgress(100);
      setState("done");
    } catch {
      // لو التحميل بالـJS فشل، بنروح للينك المباشر
      setState("error");
      window.location.href = APK_URL;
    }
  }

  const busy = state === "downloading";

  return (
    <div dir="rtl" className="min-h-screen bg-background px-4 pb-16 pt-6">
      <div className="mx-auto max-w-3xl">
        <nav className="text-[11px] text-muted-foreground">
          <Link to="/" className="underline">
            منصتك
          </Link>
          <span> / </span>
          <span>تطبيق الأندرويد</span>
        </nav>

        <header className="mt-4 rounded-3xl bg-card p-5 shadow-card">
          <div className="flex items-center gap-3">
            <img
              src="/img/mansitk-icon-192.png"
              alt="منصتك"
              width={64}
              height={64}
              className="size-16 rounded-2xl"
            />
            <div className="min-w-0">
              <h1 className="text-xl font-extrabold">تطبيق منصتك</h1>
              <p className="mt-1 text-xs text-muted-foreground">أندرويد ٧ وأحدث • مجاني</p>
              <p className="mt-1 text-xs font-bold text-foreground">
                {size ? `الحجم ${humanSize(size)}` : "الحجم حوالي ٤٠ ميجا"}
                {updatedAt ? ` • آخر تحديث ${updatedAt}` : ""}
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            نفس المنصة اللي بتذاكر منها، على تليفونك: المكتبة وأبحاث البكالوريا وأبو العريف. الكتب
            اللي بتنزّلها بتفضل معاك تقراها من غير إنترنت.
          </p>

          <button
            type="button"
            onClick={download}
            disabled={busy}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-4 text-base font-extrabold text-primary-foreground shadow-card transition active:scale-[.99] disabled:opacity-70"
          >
            {busy ? `بينزل… استنى (${progress}٪)` : state === "done" ? "✅ اتنزّل — افتح الملف وثبّته" : "⬇️ نزّل التطبيق"}
          </button>

          {busy && (
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-black/10">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${Math.max(3, progress)}%` }}
              />
            </div>
          )}

          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            {state === "done"
              ? "الملف في مجلد التنزيلات — دوس عليه واختار تثبيت."
              : state === "error"
                ? "التنزيل المباشر مش شغال على المتصفح ده — جرّب اللينك تحت."
                : "نزّل من نفس اللينك ده في أي وقت تجيب آخر نسخة."}
          </p>

          <p className="mt-1 text-center text-[11px]">
            <a href={APK_URL} download className="font-bold text-primary underline">
              لو الزرار مش بيشتغل — نزّل من اللينك ده
            </a>
          </p>
        </header>

        <section className="mt-6">
          <h2 className="text-lg font-extrabold">خطوات التثبيت</h2>
          <div className="mt-3 space-y-2">
            {STEPS.map((s) => (
              <div key={s.n} className="flex gap-3 rounded-2xl bg-card p-3 shadow-card">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-extrabold text-primary">
                  {s.n}
                </span>
                <div>
                  <p className="text-sm font-bold">{s.t}</p>
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">{s.d}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 rounded-2xl border border-amber-300/60 bg-amber-50 p-3 text-xs leading-6 text-amber-900">
            <p className="font-bold">🛡️ عن تحذير «التطبيق مش معروف»</p>
            <p className="mt-1">
              جوجل بتحذّر من أي تطبيق مش نازل من متجر Play — التحذير مش معناه إن التطبيق فيه مشكلة.
              تطبيق منصتك بينزّل من سيرفر المنصة نفسه، وده لينك رسمي. لو مش مرتاح، تقدر تكمّل من
              الموقع من المتصفح عادي.
            </p>
          </div>
        </section>

        <section className="mt-6">
          <h2 className="text-lg font-extrabold">إيه اللي في التطبيق؟</h2>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <div key={f.t} className="rounded-2xl bg-card p-3 shadow-card">
                <p className="text-sm font-bold">
                  {f.icon} {f.t}
                </p>
                <p className="mt-1 text-xs leading-6 text-muted-foreground">{f.d}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-6 rounded-2xl bg-card p-4 shadow-card">
          <h2 className="text-base font-extrabold">محتاج مساعدة؟</h2>
          <p className="mt-1 text-xs leading-6 text-muted-foreground">
            لو التثبيت وقف في أي خطوة، كلّمنا على واتساب وهنساعدك خطوة بخطوة.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href="https://wa.me/201009610022?text=%D8%A7%D9%84%D8%B3%D9%84%D8%A7%D9%85%20%D8%B9%D9%84%D9%8A%D9%83%D9%85%D8%8C%20%D9%85%D8%AD%D8%AA%D8%A7%D8%AC%20%D9%85%D8%B3%D8%A7%D8%B9%D8%AF%D8%A9%20%D9%81%D9%8A%20%D8%AA%D8%AB%D8%A8%D9%8A%D8%AA%20%D8%AA%D8%B7%D8%A8%D9%8A%D9%82%20%D9%85%D9%86%D8%B5%D8%AA%D9%83"
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-border bg-secondary px-4 py-2.5 text-sm font-bold text-secondary-foreground"
            >
              💬 واتساب الدعم
            </a>
            <Link
              to="/"
              className="rounded-xl border border-border bg-secondary px-4 py-2.5 text-sm font-bold text-secondary-foreground"
            >
              كمّل من الموقع
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
