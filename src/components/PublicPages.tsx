import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { listPublicBooks } from "@/lib/public-books.functions";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

/** يسجّل الزيارة مرة واحدة في الجلسة لكل مسار. */
function useTrackView(path: string) {
  const { user } = useAuth();
  useEffect(() => {
    const key = `mansitk_pv_${path}`;
    try {
      if (sessionStorage.getItem(key) === "1") return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* ignore */
    }
    void supabase
      .from("page_views")
      .insert({ path, is_guest: !user })
      .then(() => undefined, () => undefined);
  }, [path, user]);
}

type Pub = { id: string; slug: string; title: string; subject?: string | null; grade?: string | null; material_type?: string | null };

/** الصفحة الرئيسية العامة — للزائر اللي مش مسجّل (وبتترندر على السيرفر). */
export function PublicHome({ initialBooks }: { initialBooks?: Pub[] } = {}) {
  useTrackView("/");
  const [books, setBooks] = useState<Pub[]>(initialBooks ?? []);
  useEffect(() => {
    if (initialBooks && initialBooks.length > 0) return;
    void listPublicBooks()
      .then((rows) => setBooks((rows as Pub[]).slice(0, 8)))
      .catch(() => undefined);
  }, [initialBooks]);

  return (
    <div dir="rtl" className="mtk-public min-h-screen bg-background px-4 pb-10 pt-6">
      <header className="mx-auto max-w-3xl text-center">
        <p className="text-4xl">📚</p>
        <h1 className="mt-2 text-2xl font-extrabold">منصتك</h1>
        <p className="mt-1 text-[12px] font-bold text-primary">
          منصة عمر وعلاء · منصة علاء التعليمية · Mansitk
        </p>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          منصتك (منصة عمر وعلاء — منصة علاء) مكتبة مذكرات وكتب PDF وفيديوهات شرح لطلاب البكالوريا والثانوية
          العامة في مصر، ومعاها مساعد ذكي يجاوبك في أي وقت. حمّل الملفات أو اقرأها جوه المنصة.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Link
            to="/auth"
            search={{ mode: "signup" } as never}
            className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground"
          >
            اعمل حساب مجاني
          </Link>
          <Link
            to="/auth"
            search={{ mode: "login" } as never}
            className="rounded-xl border border-border bg-secondary px-5 py-3 text-sm font-bold text-secondary-foreground"
          >
            دخول الطلاب
          </Link>
        </div>
        <div className="mt-4 flex justify-center gap-4 text-[11px] text-muted-foreground">
          <Link to="/library" className="underline">
            تصفّح المكتبة
          </Link>
          <span>·</span>
          <span>التحميل والقراءة بحساب مجاني</span>
        </div>
      </header>

      <section className="mx-auto mt-8 max-w-3xl">
        <h2 className="mb-3 text-sm font-extrabold">أحدث الكتب</h2>
        <div className="grid gap-2">
          {books.map((b) => (
            <Link
              key={b.id}
              to="/b/$slug"
              params={{ slug: b.slug }}
              className="rounded-2xl bg-card px-4 py-3 shadow-card"
            >
              <p className="text-sm font-bold">{b.title}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {[b.subject, b.grade, b.material_type && b.material_type !== "كتاب" ? b.material_type : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </Link>
          ))}
          {books.length === 0 && (
            <p className="py-6 text-center text-xs text-muted-foreground">بنحمّل الكتب…</p>
          )}
        </div>
        <div className="mt-4 text-center">
          <Link to="/library" className="text-xs font-bold text-primary underline">
            كل الملفات
          </Link>
        </div>
      </section>
    </div>
  );
}

/** نسخة المكتبة العامة — عرض بس، والتحميل محتاج حساب. */
export function PublicLibrary({ initialBooks }: { initialBooks?: Pub[] } = {}) {
  useTrackView("/library");
  const [books, setBooks] = useState<Pub[]>(initialBooks ?? []);
  const [q, setQ] = useState("");
  useEffect(() => {
    if (initialBooks && initialBooks.length > 0) return;
    void listPublicBooks()
      .then((rows) => setBooks(rows as Pub[]))
      .catch(() => undefined);
  }, [initialBooks]);

  const shown = books.filter((b) => {
    const t = q.trim();
    if (!t) return true;
    return `${b.title} ${b.subject ?? ""} ${b.grade ?? ""}`.includes(t);
  });

  return (
    <div dir="rtl" className="mtk-public min-h-screen bg-background px-4 pb-10 pt-6">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-extrabold">مكتبة منصتك</h1>
          <Link to="/auth" className="text-xs font-bold text-primary underline">
            دخول
          </Link>
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {books.length} ملف — التصفح مجاني، والتحميل والقراءة بحساب مجاني.
        </p>
        <Link
          to="/research"
          className="mt-3 flex items-center justify-between rounded-2xl border border-primary/30 bg-primary/10 px-4 py-3"
        >
          <span className="text-sm font-extrabold text-primary">الأبحاث</span>
          <span className="text-[11px] font-bold text-primary">
            {books.filter((b) => b.material_type === "أبحاث").length} بحث جاهز — كل المواد ←
          </span>
        </Link>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث باسم الكتاب أو المادة…"
          className="mt-3 w-full rounded-xl border border-border bg-card px-3 py-3 text-sm"
        />
        <div className="mt-3 grid gap-2">
          {shown.slice(0, 60).map((b) => (
            <Link
              key={b.id}
              to="/b/$slug"
              params={{ slug: b.slug }}
              className="rounded-2xl bg-card px-4 py-3 shadow-card"
            >
              <p className="text-sm font-bold">{b.title}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {[b.subject, b.grade, b.material_type && b.material_type !== "كتاب" ? b.material_type : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </Link>
          ))}
        </div>
        <p className="mt-6 text-center text-[11px] text-muted-foreground">
          <Link to="/" className="underline">
            رجوع للرئيسية
          </Link>
        </p>
      </div>
    </div>
  );
}
