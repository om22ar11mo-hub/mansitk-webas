// صفحة عامة لكل مادة × صف: بتترندر على السيرفر عشان جوجل يلاقي المحتوى،
// وفيها كل ملفات المادة للصف ده مع لينكاتها وصفحة تسجيل.
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { listPublicBooks } from "@/lib/public-books.functions";
import { GRADES, SUBJECTS, booksFor, landingPairs, subjectOf, gradeOf } from "@/lib/seo-taxonomy";

const SITE = "https://www.mansitk.workers.dev";
const COVER = `${SITE}/og-image.png`;

export const Route = createFileRoute("/library_/$subject/$grade")({
  loader: async ({ params }) => {
    const subject = SUBJECTS.find((s) => s.slug === params.subject);
    const grade = GRADES.find((g) => g.slug === params.grade);
    if (!subject || !grade) throw notFound();
    const all = await listPublicBooks();
    const books = booksFor(all, subject.slug, grade.slug);
    if (books.length === 0) throw notFound();
    const pairs = landingPairs(all);
    const related = pairs
      .filter((p) => p.grade.slug === grade.slug && p.subject.key !== subject.key)
      .slice(0, 8)
      .map((p) => ({ name: p.subject.name, slug: p.subject.slug }));
    return { books, subject, grade, related };
  },
  head: ({ loaderData }) => {
    const d = loaderData as { subject: { name: string }; grade: { short: string; name: string }; books: { length: number } } | undefined;
    if (!d) return { meta: [{ title: "الصفحة مش موجودة | منصتك" }, { name: "robots", content: "noindex" }] };
    const title = `مذكرات ومراجعات ${d.subject.name} — ${d.grade.short} PDF | منصتك`;
    const description = `كل ملفات ${d.subject.name} لـ${d.grade.name}: ${d.books.length} مذكرة ومراجعة وملخص PDF، مع تحميل مباشر بعد حساب مجاني على منصتك.`;
    const url = `${SITE}/library/${(loaderData as any).subject.slug}/${(loaderData as any).grade.slug}`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: url },
        { property: "og:image", content: COVER },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: url }],
    };
  },
  component: SubjectGradePage,
});

function SubjectGradePage() {
  const { books, subject, grade, related } = Route.useLoaderData() as {
    books: { id: string; slug: string; title: string; subject?: string | null; material_type?: string | null }[];
    subject: { name: string; keywords: string[]; slug: string };
    grade: { name: string; short: string; slug: string };
    related: { name: string; slug: string }[];
  };

  const byType = new Map<string, number>();
  for (const b of books) {
    const t = b.material_type ?? "ملف";
    byType.set(t, (byType.get(t) ?? 0) + 1);
  }
  const types = [...byType.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <div dir="rtl" className="min-h-screen bg-background px-4 pb-12 pt-6">
      <div className="mx-auto max-w-3xl">
        <nav className="text-[11px] text-muted-foreground">
          <Link to="/" className="underline">
            منصتك
          </Link>
          <span> / </span>
          <Link to="/library" className="underline">
            المكتبة
          </Link>
          <span> / </span>
          <span>
            {subject.name} — {grade.short}
          </span>
        </nav>

        <header className="mt-3">
          <h1 className="text-xl font-extrabold">
            مذكرات ومراجعات {subject.name} — {grade.short}
          </h1>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">
            عندنا على منصتك {books.length} ملف لمادة {subject.name} لـ{grade.name}: مذكرات ومراجعات
            وملخصات وتقييمات بصيغة PDF، تقدر تفتح صفحة أي ملف وتشوف تفاصيله، والتحميل والقراءة
            جوه المنصة بحساب مجاني.
          </p>
          {types.length > 0 && (
            <p className="mt-2 text-[11px] text-muted-foreground">
              الملفات المتاحة: {types.map(([t, c]) => `${t} (${c})`).join(" · ")}
            </p>
          )}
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
          </div>
        </header>

        <section className="mt-7">
          <h2 className="mb-3 text-sm font-extrabold">
            ملفات {subject.name} — {grade.short} ({books.length})
          </h2>
          <div className="grid gap-2">
            {books.map((b) => (
              <Link
                key={b.id}
                to="/b/$slug"
                params={{ slug: b.slug }}
                className="rounded-2xl bg-card px-4 py-3 shadow-card"
              >
                <p className="text-sm font-bold">{b.title}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">{b.material_type ?? "ملف"}</p>
              </Link>
            ))}
          </div>
        </section>

        {related.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-3 text-sm font-extrabold">مواد تانية لنفس الصف</h2>
            <div className="flex flex-wrap gap-2">
              {related.map((r) => (
                <Link
                  key={r.slug}
                  to="/library/$subject/$grade"
                  params={{ subject: r.slug, grade: grade.slug }}
                  className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold"
                >
                  {r.name}
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="mt-8 text-[11px] leading-6 text-muted-foreground">
          <p>
            الملفات على منصتك مجانية للتصفح، والتحميل والقراءة محتاجين حساب مجاني بيتعمل برقم
            تليفونك في دقيقة. كل مذكرة ومراجعة هنا مرفوعة بجودة واضحة ومتظبطة على منهج
            {grade.name}.
          </p>
        </section>
      </div>
    </div>
  );
}

/** عشان نستخدمها في صفحات تانية لو احتجنا نتحقق من سلاج */
export function isKnownPair(subjectSlug: string, gradeSlug: string, rawSubject: string, rawGrade: string) {
  return subjectOf(rawSubject)?.slug === subjectSlug && gradeOf(rawGrade)?.slug === gradeSlug;
}
