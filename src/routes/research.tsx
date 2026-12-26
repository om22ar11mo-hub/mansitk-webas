// صفحة «الأبحاث»: كل ملفات الأبحاث في مكان واحد (مادة × صف)، بتترندر على السيرفر
// عشان جوجل والزائر يشوفوا المحتوى، وبنفس قواعد الزوار: تصفح ومعاينة، والتحميل بحساب.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { listPublicBooks, type PublicBook } from "@/lib/public-books.functions";

const SITE = "https://www.mansitk.workers.dev";
const COVER = `${SITE}/og-image.png`;
const RESEARCH_TYPE = "أبحاث";

export const Route = createFileRoute("/research")({
  loader: async () => {
    try {
      const books = await listPublicBooks();
      return { books: (books as PublicBook[]).filter((b) => b.material_type === RESEARCH_TYPE) };
    } catch {
      return { books: [] as PublicBook[] };
    }
  },
  head: ({ loaderData }) => {
    const count = (loaderData as { books?: PublicBook[] } | undefined)?.books?.length ?? 0;
    const title = `الأبحاث — أبحاث بكالوريا جاهزة PDF لكل المواد | منصتك`;
    const description = `${count} بحث جاهز للبكالوريا في العربي والتاريخ والإنجليزي والفيزياء والرياضيات والبرمجة والذكاء الاصطناعي — تصفح مجانًا، والتحميل والقراءة بحساب مجاني على منصتك.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: `${SITE}/research` },
        { property: "og:image", content: COVER },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: `${SITE}/research` }],
    };
  },
  component: ResearchPage,
});

function ResearchPage() {
  const { books } = Route.useLoaderData() as { books: PublicBook[] };
  const [q, setQ] = useState("");
  const [subject, setSubject] = useState("all");

  const subjects = useMemo(() => {
    const set = new Map<string, number>();
    for (const b of books) set.set(b.subject, (set.get(b.subject) ?? 0) + 1);
    return [...set.entries()].sort((a, b) => b[1] - a[1]);
  }, [books]);

  const grades = useMemo(() => {
    const set = new Map<string, number>();
    for (const b of books) if (b.grade) set.set(b.grade, (set.get(b.grade) ?? 0) + 1);
    return [...set.entries()];
  }, [books]);

  const shown = books.filter((b) => {
    if (subject !== "all" && b.subject !== subject) return false;
    const t = q.trim();
    if (!t) return true;
    return `${b.title} ${b.subject} ${b.grade ?? ""}`.includes(t);
  });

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
          <span>الأبحاث</span>
        </nav>

        <header className="mt-3">
          <h1 className="text-xl font-extrabold">الأبحاث</h1>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">
            كل أبحاث البكالوريا في مكان واحد: {books.length} بحث جاهز
            {subjects.length ? ` في ${subjects.length} مواد` : ""}
            {grades.length ? ` لـ${grades.map(([g]) => g).join(" و")}` : ""}. تقدر تفتح أي بحث وتشوف
            تفاصيله، والتحميل والقراءة جوه المنصة بحساب مجاني.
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
              كل ملفات المكتبة
            </Link>
          </div>
        </header>

        <section className="mt-6">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ابحث في الأبحاث…"
            className="w-full rounded-xl border border-border bg-card px-3 py-3 text-sm"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSubject("all")}
              className={`rounded-xl px-3 py-2 text-xs font-bold ${
                subject === "all" ? "bg-primary text-primary-foreground" : "border border-border bg-card"
              }`}
            >
              كل المواد ({books.length})
            </button>
            {subjects.map(([name, count]) => (
              <button
                key={name}
                type="button"
                onClick={() => setSubject(name)}
                className={`rounded-xl px-3 py-2 text-xs font-bold ${
                  subject === name ? "bg-primary text-primary-foreground" : "border border-border bg-card"
                }`}
              >
                {name} ({count})
              </button>
            ))}
          </div>
        </section>

        <section className="mt-6">
          <h2 className="mb-3 text-sm font-extrabold">
            {subject === "all" ? "كل الأبحاث" : `أبحاث ${subject}`} ({shown.length})
          </h2>
          {shown.length === 0 ? (
            <p className="rounded-2xl bg-card p-4 text-center text-sm text-muted-foreground">
              مفيش أبحاث مطابقة للبحث ده.
            </p>
          ) : (
            <div className="grid gap-2">
              {shown.map((b) => (
                <Link
                  key={b.id}
                  to="/b/$slug"
                  params={{ slug: b.slug }}
                  className="rounded-2xl bg-card px-4 py-3 shadow-card"
                >
                  <p className="text-sm font-bold leading-6">{b.title}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {[b.subject, b.grade, b.material_type, b.pages ? `${b.pages} صفحة` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="mt-8 text-[11px] leading-6 text-muted-foreground">
          <p>
            الأبحاث هنا مرفوعة بصيغة PDF وجاهزة للطباعة والتقديم. التصفح مجاني للكل، والتحميل
            والقراءة الكاملة محتاجين حساب مجاني بيتعمل برقم تليفونك في دقيقة.
          </p>
        </section>
      </div>
    </div>
  );
}
