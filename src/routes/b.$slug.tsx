// صفحة عامة لكل كتاب: تفتح من غير تسجيل دخول، وبتتقدّم الملف من الـWorker
// نفسه (مش لينك R2 موقّع) عشان اللينك يفضل ثابت وشغال دايمًا.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
// pdf.js بيتحمّل عند الطلب بس — استيراده في السيرفر بيكسر رندر الصفحة لجوجل
const PdfViewer = lazy(() =>
  import("@/components/PdfViewer").then((m) => ({ default: m.PdfViewer })),
);
import { toast } from "sonner";
import { getBookFileTicket, getPreviewUrl, getPublicBook, getRelatedBooks } from "@/lib/public-books.functions";
import { JsonLd } from "@/components/JsonLd";
import { useAuth } from "@/hooks/use-auth";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { studentNote } from "@/lib/book-note";

const SITE = "https://www.mansitk.workers.dev";
const OG_IMAGE = `${SITE}/og-image.png`;

export const Route = createFileRoute("/b/$slug")({
  loader: async ({ params }) => {
    try {
      const book = await getPublicBook({ data: { slug: params.slug } });
      const related = book
        ? await getRelatedBooks({ data: { slug: params.slug, limit: 6 } }).catch(() => [])
        : [];
      return { book, related };
    } catch (e) {
      console.error("public book loader failed", e);
      return { book: null, related: [] };
    }
  },
  head: ({ loaderData, params }) => {
    const b = (loaderData as { book: any } | undefined)?.book;
    const gradeShort = (() => {
      const g = String(b?.grade ?? "");
      if (g.includes("الثاني")) return "تانية بكالوريا";
      if (g.includes("الثالث")) return "ثالثة ثانوي";
      if (g.includes("الأول")) return "أولى ثانوي";
      return g;
    })();
    const kind = b?.material_type && b.material_type !== "كتاب" ? b.material_type : "مذكرة";
    // كل حقل بيزود تفرد العنوان: مادة + صف + مسار + ترم (فيه عناوين مكررة كتير)
    const scope = [b?.subject, gradeShort, b?.section, b?.term].filter(Boolean).join(" · ");
    const title = b
      ? `${kind} ${b.title} — ${scope} PDF | منصتك`.replace(/\s+/g, " ")
      : "الملف مش موجود | منصتك";
    const description = b
      ? `«${b.title}» ${kind} ${scope} على منصتك${b.pages ? ` — ${b.pages} صفحة` : ""}: تفاصيل الملف كاملة، معاينة ٣ صفحات، وقراءة أونلاين وتحميل PDF بعد حساب مجاني.`
      : "الملف ده مش موجود على منصتك.";
    const ogTitle = b ? `${kind} ${b.subject ?? ""} ${gradeShort} — ${b.title}` : "منصتك";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:type", content: "article" },
        { property: "og:title", content: ogTitle },
        { property: "og:description", content: description },
        { property: "og:image", content: OG_IMAGE },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:url", content: `${SITE}/b/${params.slug}` },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: ogTitle },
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
  const { book, related } = Route.useLoaderData() as { book: any; related: any[] };
  const { user } = useAuth();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewChecked, setPreviewChecked] = useState(false);
  // عدّاد الزيارات لصفحة الكتاب العامة (مسجل ولا زائر) — مرة واحدة في الجلسة
  useEffect(() => {
    if (!book?.slug) return;
    const key = `mansitk_pv_b_${book.slug}`;
    try {
      if (sessionStorage.getItem(key) === "1") return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* ignore */
    }
    void supabase
      .from("page_views")
      .insert({ path: `/b/${book.slug}`, is_guest: !user })
      .then(() => undefined, () => undefined);
  }, [book?.slug, user]);
  const navigate = useNavigate();
  const [busy, setBusy] = useState<"read" | "download" | null>(null);
  const [ticket, setTicket] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  // زرار الرجوع بتاع أندرويد يرجّع جوه المنصة مش يقفل التطبيق
  useEffect(() => {
    if (!history.state?.mansitkBookPage) {
      history.pushState({ mansitkBookPage: true }, "");
    }
    const onPop = () => {
      void navigate({ to: user ? "/library" : "/" });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [user, navigate]);

  // بنجيب تذكرة الملف بدري عشان التحميل يبدأ فورًا لما يدوس
  useEffect(() => {
    if (!user || !book?.slug) return;
    let alive = true;
    void getBookFileTicket({ data: { slug: book.slug } })
      .then(({ url }) => {
        if (alive) setTicket(url);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [user, book?.slug]);

  function goSignup() {
    toast.info("اعمل حسابك الأول عشان تفتح الملف");
    void navigate({
      to: "/auth",
      search: { next: `/b/${book.slug}`, mode: "signup" } as never,
    });
  }

  async function ensureTicket(): Promise<string> {
    if (ticket) return ticket;
    const { url } = await getBookFileTicket({ data: { slug: book.slug } });
    setTicket(url);
    return url;
  }

  // القراءة جوه المنصة في القارئ المدمج
  async function readInside() {
    if (!book) return;
    if (!user) return goSignup();
    setBusy("read");
    try {
      await navigate({ to: "/read/$bookId", params: { bookId: book.id } } as never);
    } catch {
      toast.error("مقدرناش نفتح القارئ — جرّب تاني");
    } finally {
      setBusy(null);
    }
  }

  // اختيار مكان الحفظ (لو المتصفح بيدعمها) — التحميل العادي بيشتغل في كل الأحوال
  async function saveToChosenPlace() {
    if (!book) return;
    if (!user) return goSignup();
    const picker = (window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<any> })
      .showSaveFilePicker;
    if (!picker) return;
    setBusy("download");
    try {
      const url = await ensureTicket();
      const handle = await picker({
        suggestedName: `${book.title}.pdf`,
        types: [{ description: "PDF", accept: { "application/pdf": [".pdf"] } }],
      });
      const res = await fetch(`${url}&dl=1`);
      const blob = await res.blob();
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      setSavedNote("الملف اتحفظ في المكان اللي اخترته ✅");
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        toast.error("مقدرناش نحفظ في المكان ده — جرّب زرار التحميل");
      }
    } finally {
      setBusy(null);
    }
  }

  // التحميل بينزل على جهاز المستخدم
  async function downloadFile() {
    if (!book) return;
    if (!user) return goSignup();
    setBusy("download");
    try {
      const url = await ensureTicket();
      const fileUrl = `${url}&dl=1`;
      const fileName = `${book.title}.pdf`;
      // بنجيب الملف كـblob الأول، وبعدها بننزّله من عندنا: كده الاسم مظبوط
      // والتحميل مضمون على جهاز المستخدم مش يفتح جوه المتصفح.
      const res = await fetch(fileUrl);
      if (!res.ok) throw new Error("fetch failed");
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = fileName;
      a.rel = "noreferrer";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      setSavedNote("الملف اتحفظ في مجلد التنزيلات على جهازك ✅");
    } catch {
      toast.error("مقدرناش ننزّل الملف — جرّب تاني");
    } finally {
      setBusy(null);
    }
  }

  if (!book) {
    return (
      <AppShell>
        <div className="mx-auto w-full max-w-md rounded-2xl bg-card p-6 text-center shadow-card">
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
      </AppShell>
    );
  }

  const meta = [book.subject, book.grade, book.section, book.term].filter(Boolean).join(" · ");
  const kindLabel = book.material_type && book.material_type !== "كتاب" ? book.material_type : "مذكرة";
  const bookUrl = `${SITE}/b/${book.slug}`;
  const bookLd = {
    "@context": "https://schema.org",
    "@type": "Book",
    name: book.title,
    inLanguage: "ar",
    bookFormat: "https://schema.org/PDF",
    numberOfPages: book.pages ?? undefined,
    genre: book.subject ?? undefined,
    about: meta || undefined,
    description: `${book.title} — ${kindLabel} ${meta}. تفاصيل الملف، معاينة ٣ صفحات، وقراءة وتحميل PDF على منصتك.`,
    url: bookUrl,
    mainEntityOfPage: bookUrl,
    datePublished: book.created_at ? String(book.created_at).slice(0, 10) : undefined,
    publisher: { "@type": "Organization", name: "منصتك", url: SITE },
  };
  const crumbsLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "منصتك", item: SITE },
      { "@type": "ListItem", position: 2, name: "المكتبة", item: `${SITE}/library` },
      { "@type": "ListItem", position: 3, name: book.title, item: bookUrl },
    ],
  };

  // الزائر (وجود جوجل): صفحة كاملة بتترندر على السيرفر — من غير AppShell
  if (!user) {
    return (
      <div dir="rtl" className="min-h-screen bg-background px-4 pb-12 pt-6">
        <JsonLd data={[bookLd, crumbsLd]} />
        <div className="mx-auto max-w-3xl">
          <nav className="text-[11px] text-muted-foreground">
            <Link to="/" className="underline">منصتك</Link>
            <span> / </span>
            <Link to="/library" className="underline">المكتبة</Link>
            <span> / {book.title}</span>
          </nav>

          <div className="mt-4 rounded-2xl bg-card p-5 shadow-card">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-primary/15 px-2.5 py-1 text-[11px] font-bold text-primary">
                {kindLabel}
              </span>
              {book.pages ? (
                <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
                  {book.pages} صفحة
                </span>
              ) : null}
              {book.term ? (
                <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
                  {book.term}
                </span>
              ) : null}
            </div>
            <h1 className="mt-3 text-xl font-extrabold leading-snug">{book.title}</h1>
            {meta && <p className="mt-1 text-sm text-muted-foreground">{meta}</p>}
            <p className="mt-2 text-[13px] leading-7 text-muted-foreground">
              {book.title} {kindLabel} في مادة {book.subject}
              {book.grade ? ` لـ${book.grade}` : ""}
              {book.pages ? ` — ${book.pages} صفحة` : ""}. تقدر تعاين أول ٣ صفحات من غير حساب،
              وتقرأ الملف كامل أو تحمّله PDF بعد ما تعمل حساب مجاني على منصتك.
            </p>
            {studentNote(book.note) && (
              <p className="mt-2 text-xs font-bold text-warning">⚠️ {studentNote(book.note)}</p>
            )}

            <div className="mt-4">
              <Row label="المادة" value={book.subject} />
              <Row label="الصف" value={book.grade} />
              <Row label="المسار" value={book.section} />
              <Row label="الترم" value={book.term} />
              <Row label="نوع الملف" value={kindLabel} />
              <Row label="عدد الصفحات" value={book.pages ? String(book.pages) : null} />
              <Row label="عدد القراءات" value={String(book.view_count ?? 0)} />
            </div>

            <a
              href={`/gate?kind=download&next=${encodeURIComponent(`/b/${book.slug}`)}`}
              className="mt-4 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-extrabold text-primary-foreground"
            >
              اعمل حساب مجاني وحمّل الملف
            </a>
            <p className="mt-2 text-center text-[11px] text-muted-foreground">
              القراءة والتحميل بحساب مجاني — برقم تليفونك في دقيقة.
            </p>
          </div>

          {(related ?? []).length > 0 && (
            <section className="mt-5">
              <h2 className="mb-2 text-base font-extrabold">كتب تانية في {book.subject}</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {(related ?? []).slice(0, 6).map((r: any) => (
                  <Link
                    key={r.id}
                    to="/b/$slug"
                    params={{ slug: r.slug }}
                    className="rounded-2xl bg-card px-3 py-2.5 shadow-card"
                  >
                    <span className="line-clamp-2 block text-[13px] font-bold leading-snug">{r.title}</span>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">
                      {[r.grade, r.term, r.pages ? `${r.pages} صفحة` : null].filter(Boolean).join(" · ")}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <p className="mt-6 text-center text-xs text-muted-foreground">
            من منصة «منصتك» — مكتبة ملفات ومساعد دراسي لكل طالب.
          </p>
        </div>
      </div>
    );
  }

  return (
    <AppShell>
      <div className="w-full" dir="rtl">
        <JsonLd data={[bookLd, crumbsLd]} />
        <Link
          to={user ? "/library" : "/"}
          className="mb-3 inline-flex items-center gap-1 rounded-xl bg-card px-3 py-2 text-xs font-bold text-foreground shadow-card"
        >
          ← رجوع للمنصة
        </Link>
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
          <p className="mt-2 text-[13px] leading-7 text-muted-foreground">
            {book.title} {kindLabel} في مادة {book.subject}
            {book.grade ? ` لـ${book.grade}` : ""}
            {book.pages ? ` — ${book.pages} صفحة` : ""}. تقدر تعاين أول ٣ صفحات من غير حساب، وتقرأ الملف كامل
            أو تحمّله PDF بعد ما تعمل حساب مجاني على منصتك.
          </p>
          {studentNote(book.note) && <p className="mt-2 text-xs font-bold text-warning">⚠️ {studentNote(book.note)}</p>}

          {/* الزائر: معاينة محدودة + دعوة واضحة لتسجيل الدخول بدل أي تحويل مفاجئ */}
          {!user ? (
            <div className="mt-4 space-y-3">
              <button
                type="button"
                onClick={() => {
                  setPreviewOpen((v) => !v);
                  if (!previewUrl) {
                    void getPreviewUrl({ data: { slug: book.slug } })
                      .then((r) => {
                        setPreviewUrl(r.url);
                        setPreviewChecked(true);
                      })
                      .catch(() => {
                        setPreviewUrl(null);
                        setPreviewChecked(true);
                      });
                  }
                }}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-base font-bold text-primary-foreground"
              >
                👁️ {previewOpen ? "اقفل المعاينة" : "معاينة أول ٣ صفحات"}
              </button>
              {previewOpen && (
                <div className="overflow-hidden rounded-2xl border border-border bg-card">
                  {previewUrl ? (
                    <Suspense fallback={<p className="p-6 text-center text-xs text-muted-foreground">بنجهّز المعاينة…</p>}>
                      <PdfViewer url={previewUrl} maxPages={3} />
                    </Suspense>
                  ) : (
                    <p className="p-6 text-center text-xs text-muted-foreground">
                      {previewChecked
                        ? "المعاينة مش متاحة للملف ده — سجّل دخولك واقرأه كامل."
                        : "بنجهّز المعاينة…"}
                    </p>
                  )}
                  <p className="border-t border-border px-3 py-2 text-center text-[11px] text-muted-foreground">
                    دي معاينة ٣ صفحات بس — الكتاب كامل ({(book.pages ?? 0) || "؟"} صفحة) مع الحساب.
                  </p>
                </div>
              )}
              <div className="rounded-2xl border border-primary/30 bg-primary/10 p-4 text-center">
                <p className="text-sm font-extrabold">القراءة الكاملة والتحميل محتاجين حساب</p>
                <p className="mt-1 text-[11px] leading-6 text-muted-foreground">
                  حساب مجاني برقم تليفونك في دقيقة — وترجع لنفس الكتاب على طول.
                </p>
                <a
                  href={`/gate?kind=download&next=${encodeURIComponent(`/b/${book.slug}`)}`}
                  className="mt-3 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-extrabold text-primary-foreground"
                >
                  سجّل دخولك وحمّل الملف
                </a>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-3">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void readInside()}
                style={{ touchAction: "manipulation" }}
                className="relative z-10 flex min-h-[52px] w-full items-center justify-center rounded-xl bg-primary px-4 text-base font-bold text-primary-foreground disabled:opacity-60"
              >
                {busy === "read" ? "بنفتح…" : "قراءة في المنصة"}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void downloadFile()}
                style={{ touchAction: "manipulation" }}
                className="relative z-10 flex min-h-[52px] w-full items-center justify-center rounded-xl border border-border bg-secondary px-4 text-base font-bold text-secondary-foreground disabled:opacity-60"
              >
                {busy === "download" ? "بيتحمّل…" : "تحميل الملف"}
              </button>
            </div>
          )}

          {user && typeof window !== "undefined" && "showSaveFilePicker" in window && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void saveToChosenPlace()}
              className="mt-2 w-full text-center text-[11px] text-muted-foreground underline disabled:opacity-60"
            >
              أو اختار مكان الحفظ بنفسك
            </button>
          )}
          {savedNote && (
            <p className="mt-3 rounded-xl bg-success/15 px-3 py-2 text-center text-xs font-bold text-success">
              {savedNote}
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

        {(related ?? []).length > 0 && (
          <section className="mt-5">
            <h2 className="mb-2 text-base font-extrabold">
              كتب تانية في {book.subject}
            </h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {(related ?? []).slice(0, 6).map((r: any) => (
                <Link
                  key={r.id}
                  to="/b/$slug"
                  params={{ slug: r.slug }}
                  className="rounded-2xl bg-card px-3 py-2.5 shadow-card"
                >
                  <span className="line-clamp-2 block text-[13px] font-bold leading-snug">{r.title}</span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">
                    {[r.grade, r.term, r.pages ? `${r.pages} صفحة` : null].filter(Boolean).join(" · ")}
                  </span>
                </Link>
              ))}
            </div>
            <Link
              to="/library"
              className="mt-3 inline-flex text-[12px] font-bold text-primary underline"
            >
              كل ملفات المكتبة ({book.subject})
            </Link>
          </section>
        )}

        <p className="mt-4 text-center text-xs text-muted-foreground">
          من منصة «منصتك» — مكتبة ملفات ومساعد دراسي لكل طالب.
        </p>
      </div>
    </AppShell>
  );
}
