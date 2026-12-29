// صفحة عامة لكل مدرس: اسمه ومواده وفيديوهاته وملفاته — بتترندر على السيرفر
// عشان لو حد كتب اسم المدرس يلاقي المنصة.
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { getPublicTeacher } from "@/lib/teachers.functions";
import { getBooksBySubject } from "@/lib/public-books.functions";
import { JsonLd } from "@/components/JsonLd";

const SITE = "https://www.mansitk.workers.dev";
const COVER = `${SITE}/og-image.png`;

export const Route = createFileRoute("/teacher/$slug")({
  loader: async ({ params }) => {
    const data = await getPublicTeacher({ data: { slug: params.slug } });
    if (!data) throw notFound();
    const books = await getBooksBySubject({ data: { subject: data.teacher.subject, limit: 8 } }).catch(
      () => [],
    );
    return { ...data, books };
  },
  head: ({ loaderData, params }) => {
    const d = loaderData as
      | { teacher: { name: string; subject: string }; videos: { length: number } }
      | undefined;
    if (!d) return { meta: [{ title: "المدرس مش موجود | منصتك" }] };
    const name = d.teacher.name;
    const subject = d.teacher.subject;
    const title = `${name} — ${subject} | فيديوهات وملفات على منصتك`;
    const description = `صفحة ${name} على منصتك (منصة عمر وعلاء): ${d.videos.length} فيديو شرح في ${subject}، وملفاته ومذكراته PDF مع تحميل بعد حساب مجاني.`;
    const url = `${SITE}/teacher/${params.slug}`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: `${name} — ${subject} | منصتك` },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
        { property: "og:url", content: url },
        { property: "og:image", content: COVER },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: url }],
    };
  },
  component: TeacherPage,
});

function TeacherPage() {
  const data = Route.useLoaderData() as {
    teacher: { name: string; subject: string; icon: string | null; channelUrl: string | null };
    videos: { id: string; title: string; grade: string | null; kind: string | null }[];
    materialCount: number;
  };
  const { teacher, videos, materialCount, books } = data as typeof data & {
    books: { id: string; slug: string; title: string; grade: string | null; term: string | null }[];
  };
  const grades = [...new Set(videos.map((v) => v.grade).filter(Boolean))] as string[];

  const teacherUrl = `${SITE}/teacher/${teacher.slug}`;
  const teacherLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: teacher.name,
    jobTitle: `مدرس ${teacher.subject}`,
    knowsAbout: [teacher.subject, ...grades].filter(Boolean),
    url: teacherUrl,
    image: teacher.iconUrl ?? undefined,
    sameAs: teacher.channelUrl ? [teacher.channelUrl] : undefined,
  };
  const crumbsLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "منصتك", item: SITE },
      { "@type": "ListItem", position: 2, name: "المدرسون", item: `${SITE}/teachers` },
      { "@type": "ListItem", position: 3, name: teacher.name, item: teacherUrl },
    ],
  };

  return (
    <div dir="rtl" className="min-h-screen bg-background px-4 pb-12 pt-6">
      <JsonLd data={[teacherLd, crumbsLd]} />
      <div className="mx-auto max-w-3xl">
        <nav className="text-[11px] text-muted-foreground">
          <Link to="/" className="underline">
            منصتك
          </Link>
          <span> / </span>
          <Link to="/teachers" className="underline">
            المدرسون
          </Link>
          <span> / {teacher.name}</span>
        </nav>

        <header className="mt-4 flex items-start gap-4">
          <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary/20 text-2xl font-extrabold text-primary">
            {teacher.icon?.trim() || teacher.name.slice(0, 1)}
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold">{teacher.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{teacher.subject}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {[`${videos.length} فيديو`, materialCount > 0 ? `${materialCount} ملف` : null, ...grades]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </header>

        <p className="mt-4 text-sm leading-7 text-muted-foreground">
          كل فيديوهات وملفات {teacher.name} في مادة {teacher.subject} على منصتك: مراجعات وشرح
          مرتبين، وتقدر تتابع تقدمك وتحمل المذكرات بعد ما تعمل حساب مجاني.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            to="/auth"
            search={{ mode: "signup" } as never}
            className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground"
          >
            اعمل حساب مجاني
          </Link>
          {teacher.channelUrl && (
            <a
              href={teacher.channelUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-border bg-secondary px-4 py-2.5 text-sm font-bold text-secondary-foreground"
            >
              قناة المدرس على يوتيوب
            </a>
          )}
        </div>

        {videos.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-3 text-sm font-extrabold">فيديوهات {teacher.name}</h2>
            <div className="grid gap-2">
              {videos.slice(0, 24).map((v) => (
                <div key={v.id} className="rounded-2xl bg-card px-4 py-3 shadow-card">
                  <p className="text-sm font-bold">{v.title}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {[v.kind, v.grade].filter(Boolean).join(" · ")}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {(books ?? []).length > 0 && (
          <section className="mt-8">
            <h2 className="mb-3 text-sm font-extrabold">ملفات في مادة {teacher.subject}</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {(books ?? []).map((b) => (
                <Link
                  key={b.id}
                  to="/b/$slug"
                  params={{ slug: b.slug }}
                  className="rounded-2xl bg-card px-4 py-3 shadow-card"
                >
                  <span className="line-clamp-2 block text-[13px] font-bold leading-snug">{b.title}</span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    {[b.grade, b.term].filter(Boolean).join(" · ")}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="mt-8 text-[11px] leading-6 text-muted-foreground">
          <p>
            منصتك (منصة عمر وعلاء) بتجمع شرح المدرسين وملفات المذاكرة في مكان واحد لطلاب
            البكالوريا والثانوية العامة في مصر.
          </p>
        </section>
      </div>
    </div>
  );
}
