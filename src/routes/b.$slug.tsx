// صفحة عامة لكل كتاب: تفتح من غير تسجيل دخول، وبتتقدّم الملف من الـWorker
// نفسه (مش لينك R2 موقّع) عشان اللينك يفضل ثابت وشغال دايمًا.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { getBookFileTicket, getPublicBook } from "@/lib/public-books.functions";
import { useAuth } from "@/hooks/use-auth";

const SITE = "https://www.mansitk.workers.dev";
const OG_IMAGE = `${SITE}/og-image.png`;

export const Route = createFileRoute("/b/$slug")({
  loader: async ({ params }) => {
    try {
      const book = await getPublicBook({ data: { slug: params.slug } });
      return { book };
    } catch (e) {
      console.error("public book loader failed", e);
      return { book: null };
    }
  },
  head: ({ loaderData, params }) => {
    const b = (loaderData as { book: any } | undefined)?.book;
    const title = b ? `${b.title} | منصتك` : "الكتاب مش موجود | منصتك";
    const parts = b
      ? [b.subject, b.grade, b.section, b.term, b.material_type && b.material_type !== "كتاب" ? b.material_type : null]
      : [];
    const description = b
      ? `${parts.filter(Boolean).join(" · ")} — اقرأ وحمّل الملف مجانًا من مكتبة منصتك.`
      : "الملف ده مش موجود على منصتك.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:type", content: "article" },
        { property: "og:title", content: b ? b.title : "منصتك" },
        { property: "og:description", content: description },
        { property: "og:image", content: OG_IMAGE },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:url", content: `${SITE}/b/${params.slug}` },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: b ? b.title : "منصتك" },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: OG_IMAGE },
      ],
      links: [{ rel: "canonical", href: `${SITE}/b/${params.slug}` }],
    };
  },
  component: PublicBookPage,
});

function Row({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/60 py-2 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-bold">{value}</span>
    </div>
  );
}

function PublicBookPage() {
  const { book } = Route.useLoaderData() as { book: any };
  const { user } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  // التحميل والقراءة للطلبة المسجلين بس
  async function openFile(download: boolean) {
    if (!book) return;
    if (!user) {
      toast.info("سجّل دخولك الأول عشان تفتح الملف");
      void navigate({ to: "/auth", search: { next: `/b/${book.slug}` } as never });
      return;
    }
    setBusy(true);
    try {
      const { url } = await getBookFileTicket({ data: { slug: book.slug } });
      window.location.href = download ? `${url}&dl=1` : url;
    } catch {
      toast.error("مقدرناش نفتح الملف — جرّب تسجل دخول تاني");
      void navigate({ to: "/auth", search: { next: `/b/${book.slug}` } as never });
    } finally {
      setBusy(false);
    }
  }

  if (!book) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-md rounded-2xl bg-card p-6 text-center shadow-card">
          <p className="text-lg font-extrabold">الملف ده مش موجود</p>
          <p className="mt-2 text-sm text-muted-foreground">
            ممكن اللينك قديم أو الملف اتشال من المكتبة.
          </p>
          <Link
            to="/"
            className="mt-4 inline-flex items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
          >
            روح للمنصة
          </Link>
        </div>
      </div>
    );
  }

  const meta = [book.subject, book.grade, book.section, book.term].filter(Boolean).join(" · ");

  return (
    <div className="min-h-screen bg-background px-4 py-6" dir="rtl">
      <div className="mx-auto w-full max-w-xl">
        <div className="rounded-2xl bg-card p-5 shadow-card">
          <div className="flex flex-wrap items-center gap-2">
            {book.material_type && book.material_type !== "كتاب" && (
              <span className="rounded-full bg-primary/15 px-2.5 py-1 text-[11px] font-bold text-primary">
                {book.material_type}
              </span>
            )}
            {book.pages ? (
              <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
                {book.pages} صفحة
              </span>
            ) : null}
          </div>

          <h1 className="mt-3 text-xl font-extrabold leading-snug">{book.title}</h1>
          {meta && <p className="mt-1 text-sm text-muted-foreground">{meta}</p>}
          {book.note && <p className="mt-2 text-xs font-bold text-warning">⚠️ {book.note}</p>}

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void openFile(true)}
              className="inline-flex items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-60"
            >
              تحميل الملف
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void openFile(false)}
              className="inline-flex items-center justify-center rounded-xl bg-secondary px-4 py-3 text-sm font-bold text-secondary-foreground disabled:opacity-60"
            >
              قراءة في المتصفح
            </button>
          </div>

          {!user && (
            <p className="mt-3 rounded-xl bg-surface px-3 py-2 text-center text-[11px] text-muted-foreground">
              التحميل والقراءة للطلبة المسجلين — اضغط أي زرار وسجّل دخولك، وهترجع لنفس الكتاب.
            </p>
          )}

          <div className="mt-4">
            <Row label="المادة" value={book.subject} />
            <Row label="الصف" value={book.grade} />
            <Row label="المسار" value={book.section} />
            <Row label="الترم" value={book.term} />
            <Row label="نوع الملف" value={book.material_type} />
            <Row label="عدد الصفحات" value={book.pages ? String(book.pages) : null} />
            <Row label="عدد القراءات" value={String(book.view_count ?? 0)} />
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-muted-foreground">
          من منصة «منصتك» — مكتبة ملفات ومساعد دراسي لكل طالب.
        </p>
      </div>
    </div>
  );
}
