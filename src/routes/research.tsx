// صفحة «الأبحاث» — متوقفة مؤقتًا لحين مراجعة الأسئلة الرسمية.
// مش معروضة للطلبة: مفيش أي كارت أو زر بيوصلها، ومش في السايت ماب، وبتقول للبحث
// إنها noindex. الكتب نفسها متشالة من قوايم المكتبة لحد ما المراجعة تخلص.
import { createFileRoute, Link } from "@tanstack/react-router";

const SITE = "https://www.mansitk.workers.dev";

export const Route = createFileRoute("/research")({
  head: () => ({
    meta: [
      { title: "الأبحاث — قيد المراجعة | منصتك" },
      { name: "description", content: "قسم الأبحاث على منصتك قيد المراجعة حاليًا." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "الأبحاث — قيد المراجعة | منصتك" },
      { property: "og:description", content: "قسم الأبحاث على منصتك قيد المراجعة حاليًا." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE}/research` },
    ],
  }),
  component: ResearchUnderReview,
});

function ResearchUnderReview() {
  return (
    <div dir="rtl" className="mtk-public min-h-screen bg-background px-4 pb-10 pt-6">
      <div className="mx-auto max-w-2xl">
        <nav className="mb-4 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
          <Link to="/" className="hover:text-primary">
            منصتك
          </Link>
          <span>/</span>
          <Link to="/library" className="hover:text-primary">
            المكتبة
          </Link>
          <span>/</span>
          <span className="text-foreground">الأبحاث</span>
        </nav>

        <section className="rounded-2xl bg-card p-6 text-center shadow-card">
          <h1 className="text-xl font-extrabold">الأبحاث قيد المراجعة</h1>
          <p className="mt-3 text-sm leading-7 text-muted-foreground">
            بنراجع كل الأبحاث حاليًا للتأكد إنها مطابقة لأسئلة وزارة التربية والتعليم الرسمية،
            وبعد ما تخلص المراجعة هتلاقيها هنا تاني. لحد ساعتها القسم متوقف.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link
              to="/library"
              className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground"
            >
              روح لمكتبة الملفات
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
