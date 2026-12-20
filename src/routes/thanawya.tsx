// صفحة تجميعية للصفوف التلاتة: «مذكرات ثانوية عامة»، «كتب الوزارة PDF».
import { createFileRoute, Link } from "@tanstack/react-router";
import { listPublicBooks } from "@/lib/public-books.functions";
import { GRADES, landingPairs } from "@/lib/seo-taxonomy";

const SITE = "https://www.mansitk.workers.dev";

export const Route = createFileRoute("/thanawya")({
  loader: async () => {
    const books = await listPublicBooks();
    const pairs = landingPairs(books);
    const byGrade = GRADES.map((g) => ({
      grade: { slug: g.slug, name: g.name, short: g.short },
      subjects: pairs
        .filter((p) => p.grade.slug === g.slug)
        .map((p) => ({ slug: p.subject.slug, name: p.subject.name, count: p.count })),
      total: pairs.filter((p) => p.grade.slug === g.slug).reduce((n, p) => n + p.count, 0),
    }));
    return { byGrade, total: books.length };
  },
  head: () => ({
    meta: [
      { title: "مذكرات ومراجعات وملخصات PDF — ثانوية عامة وبكالوريا | منصتك" },
      {
        name: "description",
        content:
          "مكتبة PDF لطلاب الثانوية العامة والبكالوريا: مذكرات، مراجعات، ملخصات، كتب الوزارة وتقييمات أسبوعية لكل المواد، مع قراءة أونلاين وتحميل بعد حساب مجاني.",
      },
      { property: "og:title", content: "مذكرات ومراجعات ثانوية عامة PDF | منصتك" },
      { property: "og:description", content: "كل مواد الثانوية والبكالوريا في مكتبة واحدة." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE}/thanawya` },
      { property: "og:image", content: `${SITE}/og-image.png` },
    ],
    links: [{ rel: "canonical", href: `${SITE}/thanawya` }],
  }),
  component: ThanawyaPage,
});

function ThanawyaPage() {
  const { byGrade } = Route.useLoaderData() as {
    byGrade: {
      grade: { slug: string; name: string; short: string };
      subjects: { slug: string; name: string; count: number }[];
      total: number;
    }[];
    total: number;
  };

  return (
    <div dir="rtl" className="min-h-screen bg-background px-4 pb-12 pt-6">
      <div className="mx-auto max-w-3xl">
        <nav className="text-[11px] text-muted-foreground">
          <Link to="/" className="underline">
            منصتك
          </Link>
          <span> / الثانوية</span>
        </nav>
        <h1 className="mt-3 text-xl font-extrabold">مذكرات ومراجعات الثانوية العامة والبكالوريا</h1>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          ملفات PDF لكل صفوف الثانوي: مذكرات شرح، مراجعات نهائية، ملخصات، تقييمات الوزارة،
          تقييمات أسبوعية، ومواصفات امتحانية. اختار صفك ومادتك وافتح الملف، أو حمّله بعد ما تعمل
          حساب مجاني.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            to="/auth"
            search={{ mode: "signup" } as never}
            className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground"
          >
            اعمل حساب مجاني
          </Link>
          <Link
            to="/library"
            className="rounded-xl border border-border bg-secondary px-4 py-2.5 text-sm font-bold text-secondary-foreground"
          >
            كل الملفات
          </Link>
          <Link
            to="/baccalaureate"
            className="rounded-xl border border-border bg-secondary px-4 py-2.5 text-sm font-bold text-secondary-foreground"
          >
            بكالوريا
          </Link>
        </div>

        {byGrade.map((g) => (
          <section key={g.grade.slug} className="mt-8">
            <h2 className="mb-1 text-sm font-extrabold">
              {g.grade.name} — {g.grade.short}
            </h2>
            <p className="mb-3 text-[11px] text-muted-foreground">{g.total} ملف</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {g.subjects.map((s) => (
                <Link
                  key={s.slug}
                  to="/library/$subject/$grade"
                  params={{ subject: s.slug, grade: g.grade.slug }}
                  className="rounded-2xl bg-card px-4 py-3 shadow-card"
                >
                  <p className="text-sm font-bold">{s.name}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{s.count} ملف</p>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
