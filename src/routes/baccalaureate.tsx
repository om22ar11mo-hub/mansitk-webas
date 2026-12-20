// صفحة تجميعية لكلمات البحث العامة: «مذكرات بكالوريا»، «كتب بكالوريا PDF».
import { createFileRoute, Link } from "@tanstack/react-router";
import { listPublicBooks } from "@/lib/public-books.functions";
import { GRADES, landingPairs } from "@/lib/seo-taxonomy";

const SITE = "https://www.mansitk.workers.dev";

export const Route = createFileRoute("/baccalaureate")({
  loader: async () => {
    const books = await listPublicBooks();
    const pairs = landingPairs(books).filter((p) => p.grade.slug === "second-secondary");
    const latest = books.slice(0, 12).map((b) => ({ slug: b.slug, title: b.title, material_type: b.material_type }));
    return { pairs, latest, total: books.length };
  },
  head: () => ({
    meta: [
      { title: "مذكرات ومراجعات بكالوريا 2027 PDF — كل المواد | منصتك" },
      {
        name: "description",
        content:
          "مذكرات بكالوريا ومراجعات وملخصات PDF لكل المواد (تاريخ، جغرافيا، عربي، رياضيات، كيمياء، فيزياء، أحياء) لتانية بكالوريا، مع تحميل وقراءة أونلاين على منصتك.",
      },
      { property: "og:title", content: "مذكرات ومراجعات بكالوريا PDF | منصتك" },
      { property: "og:description", content: "كل مذكرات ومراجعات تانية بكالوريا في مكان واحد." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE}/baccalaureate` },
      { property: "og:image", content: `${SITE}/og-image.png` },
    ],
    links: [{ rel: "canonical", href: `${SITE}/baccalaureate` }],
  }),
  component: BaccalaureatePage,
});

function BaccalaureatePage() {
  const { pairs, latest } = Route.useLoaderData() as {
    pairs: { subject: { slug: string; name: string }; count: number }[];
    latest: { slug: string; title: string; material_type?: string | null }[];
    total: number;
  };
  const grade = GRADES.find((g) => g.slug === "second-secondary")!;

  return (
    <div dir="rtl" className="min-h-screen bg-background px-4 pb-12 pt-6">
      <div className="mx-auto max-w-3xl">
        <nav className="text-[11px] text-muted-foreground">
          <Link to="/" className="underline">
            منصتك
          </Link>
          <span> / بكالوريا</span>
        </nav>
        <h1 className="mt-3 text-xl font-extrabold">مذكرات ومراجعات بكالوريا PDF</h1>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          كل ملفات {grade.name} (تانية بكالوريا) في مكان واحد: مذكرات الشرح، مراجعات آخر العام،
          ملخصات، تقييمات الوزارة والتقييمات الأسبوعية، ومواصفات الامتحانات — بصيغة PDF تقدر
          تقرأها جوه المنصة أو تحمّلها على جهازك.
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
            تصفّح المكتبة
          </Link>
        </div>

        <section className="mt-8">
          <h2 className="mb-3 text-sm font-extrabold">المواد</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {pairs.map((p) => (
              <Link
                key={p.subject.slug}
                to="/library/$subject/$grade"
                params={{ subject: p.subject.slug, grade: grade.slug }}
                className="rounded-2xl bg-card px-4 py-3 shadow-card"
              >
                <p className="text-sm font-bold">{p.subject.name}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">{p.count} ملف</p>
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="mb-3 text-sm font-extrabold">أحدث الملفات</h2>
          <div className="grid gap-2">
            {latest.map((b) => (
              <Link
                key={b.slug}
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
      </div>
    </div>
  );
}
