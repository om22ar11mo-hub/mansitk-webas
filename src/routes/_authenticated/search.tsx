import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { fetchAllRows } from "@/lib/fetch-all";
import { useQuery } from "@tanstack/react-query";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { useState } from "react";
import { toast } from "sonner";
import { Search as SearchIcon, FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const searchSchema = z.object({
  q: fallback(z.string(), "").default(""),
});

export const Route = createFileRoute("/_authenticated/search")({
  validateSearch: zodValidator(searchSchema),
  head: () => ({
    meta: [
      { title: "البحث | منصتك" },
      { name: "description", content: "ابحث في كتب ومدرسي وإعلانات وآيات وأحاديث منصتك." },
      { property: "og:title", content: "البحث | منصتك" },
      { property: "og:description", content: "ابحث عن أي محتوى داخل منصتك." },
    ],
  }),
  component: SearchPage,
});

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .trim();

function SearchPage() {
  const { q } = Route.useSearch();
  const navigate = useNavigate();
  const [term, setTerm] = useState(q);
  const [reqBusy, setReqBusy] = useState(false);
  const [reqSent, setReqSent] = useState(false);
  const { user, profile } = useAuth();
  const key = norm(q);

  const { data, isLoading } = useQuery({
    queryKey: ["global-search"],
    staleTime: 60_000,
    queryFn: async () => {
      const [books, teachers, anns, verses, hadiths, videos, courses, courseLessons] = await Promise.all([
        fetchAllRows<any>(() => supabase.from("books").select("id, title, subject")),
        fetchAllRows<any>(() => supabase.from("youtube_links").select("id, name, subject, url")),
        fetchAllRows<any>(() => supabase.from("announcements").select("id, title, content")),
        fetchAllRows<any>(() => supabase.from("quran_verses").select("id, text, ref")),
        fetchAllRows<any>(() => supabase.from("hadiths").select("id, text, ref")),
        fetchAllRows<any>(() =>
          supabase.from("videos").select("id, title, kind, subjects(name), youtube_links(name)"),
        ),
        fetchAllRows<any>(() => supabase.from("courses").select("id, title, description")),
        fetchAllRows<{ video_id: string }>(() => supabase.from("course_videos").select("video_id")),
      ]);
      // دروس الكورسات بتظهر جوه صفحة الكورس، مش في نتايج البحث كفيديوهات مستقلة
      const lessonIds = new Set((courseLessons ?? []).map((row) => row.video_id));
      return {
        books,
        teachers,
        anns,
        verses,
        hadiths,
        videos: (videos ?? []).filter((v: any) => !lessonIds.has(v.id)),
        courses,
      };
    },
  });

  // البحث بكلمة كلمة (مش الجملة كلها) + جمع/مفرد شائع، عشان «أبحاث» تلاقي «بحث»
  // و«بحث التاريخ» تلاقي «بحث بكالوريا — التاريخ: ...».
  const words = key.split(/\s+/).filter(Boolean);
  const SYNONYMS: Record<string, string> = {
    ابحاث: "بحث",
    بحوث: "بحث",
    كتب: "كتاب",
    مراجعات: "مراجعه",
    مذكرات: "مذكره",
    ملازم: "ملزمه",
    ملخصات: "ملخص",
    تلخيصات: "تلخيص",
    امتحانات: "امتحان",
    اختبارات: "اختبار",
    تقييمات: "تقييم",
    اداءات: "اداء",
    اسئله: "سوال",
    نماذج: "نموذج",
    دروس: "درس",
    فصول: "فصل",
    وحدات: "وحده",
    شهور: "شهر",
    اسابيع: "اسبوع",
    اجابات: "اجابه",
    حلول: "حل",
  };
  const variants = (w: string) => (SYNONYMS[w] ? [w, SYNONYMS[w]] : [w]);

  // بحث تقريبي: كلمة من أول السؤال تطابق أي كلمة في العنوان
  const STOP = new Set([
    "كتاب","كتب","مذكره","ملخص","مراجعه","مراجعات","موجود","عايز","عاوز","فين","عندك",
    "من","علي","عن","في","هل","ايه","واحد","جديد","الصف","الثانوي","بكالوريا","منهج",
  ]);
  const fuzzy = (...parts: (string | null | undefined)[]) => {
    const meaningful = words.filter((w) => !STOP.has(w) && w.length > 2);
    if (meaningful.length === 0) return false;
    const hay = norm(parts.filter(Boolean).join(" ")).split(/\s+/);
    return meaningful.some((w) => {
      const stem = w.slice(0, Math.max(3, Math.min(5, w.length)));
      return hay.some((h) => h.startsWith(stem) || h.includes(stem));
    });
  };

  const hit = (...parts: (string | null | undefined)[]) => {
    if (words.length === 0) return false;
    const hay = norm(parts.filter(Boolean).join(" "));
    return words.every((w) => variants(w).some((v) => hay.includes(v)));
  };

  const books = (data?.books ?? []).filter((b) => hit(b.title, b.subject));
  const nearBooks =
    books.length === 0 ? (data?.books ?? []).filter((b) => fuzzy(b.title, b.subject)).slice(0, 8) : [];
  const teachers = (data?.teachers ?? []).filter((t) => hit(t.name, t.subject));
  const anns = (data?.anns ?? []).filter((a) => hit(a.title, a.content));
  const verses = (data?.verses ?? []).filter((v) => hit(v.text, v.ref));
  const hadiths = (data?.hadiths ?? []).filter((h) => hit(h.text, h.ref));
  const videos = (data?.videos ?? []).filter((v: any) =>
    hit(v.title, v.subjects?.name, v.youtube_links?.name),
  );
  const courses = (data?.courses ?? []).filter((c) => hit(c.title, c.description));
  const total =
    books.length +
    teachers.length +
    anns.length +
    verses.length +
    hadiths.length +
    videos.length +
    courses.length;

  return (
    <AppShell>
      <SectionTitle icon="🔎" title="البحث في المنصة" />

      <form
        className="relative mb-4"
        onSubmit={(e) => {
          e.preventDefault();
          void navigate({ to: "/search", search: { q: term } });
        }}
      >
        <SearchIcon className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="اكتب اسم كتاب، مادة، مدرس، إعلان، آية أو حديث..."
          className="pr-9"
        />
      </form>

      {key.length === 0 ? (
        <EmptyState text="اكتب كلمة للبحث" />
      ) : isLoading ? (
        <p className="text-center text-sm text-muted-foreground">جاري البحث...</p>
      ) : total === 0 && nearBooks.length > 0 ? (
        <div className="space-y-3">
          <p className="text-xs font-semibold text-muted-foreground">مفيش نتيجة مطابقة تمامًا — دي أقرب نتايج:</p>
          <section className="space-y-2">
            {nearBooks.map((b) => (
              <Link
                key={b.id}
                to="/read/$bookId"
                params={{ bookId: b.id }}
                className="flex items-center gap-3 rounded-xl bg-card p-3 shadow-card"
              >
                <FileText className="size-5 text-primary" />
                <div>
                  <p className="font-bold">{b.title}</p>
                  <p className="text-xs text-muted-foreground">{b.subject}</p>
                </div>
              </Link>
            ))}
          </section>
        </div>
      ) : total === 0 ? (
        <div className="rounded-2xl bg-card p-4 shadow-card">
          <p className="text-sm font-extrabold">الكتاب اللي بتدور عليه مش موجود</p>
          <p className="mt-1 text-xs text-muted-foreground">
            ابعت طلب للإدارة باسم «{q}» — أبو العريف بيراجع الطلبات الأول، ولو مش موجود فعلًا بيوصل للإدارة.
          </p>
          <Button
            className="mt-3 w-full"
            disabled={reqBusy || reqSent}
            onClick={async () => {
              if (!user) {
                toast.error("لازم تسجل دخول عشان تبعت طلب");
                return;
              }
              setReqBusy(true);
              try {
                const subject = `طلب كتاب: ${q}`.slice(0, 120);
                const { error } = await supabase.from("support_tickets").insert({
                  user_id: user.id,
                  student_name: profile?.name || "طالب",
                  subject,
                  message: `الطالب بيدور على: ${q}`,
                  status: "ai_review",
                });
                if (error) throw error;
                setReqSent(true);
                toast.success("الطلب وصل — أبو العريف هيراجعه الأول");
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "تعذّر إرسال الطلب");
              } finally {
                setReqBusy(false);
              }
            }}
          >
            {reqSent ? "الطلب اتبعت ✓" : reqBusy ? "بنبعت…" : "ابعت طلب للإدارة"}
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          <p className="text-xs font-semibold text-muted-foreground">{total} نتيجة</p>

          {books.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-extrabold">📚 الكتب</h3>
              {books.map((b) => (
                <Link
                  key={b.id}
                  to="/read/$bookId"
                  params={{ bookId: b.id }}
                  className="flex items-center gap-3 rounded-xl bg-card p-3 shadow-card"
                >
                  <FileText className="size-5 text-primary" />
                  <div>
                    <p className="font-bold">{b.title}</p>
                    <p className="text-xs text-muted-foreground">{b.subject}</p>
                  </div>
                </Link>
              ))}
            </section>
          )}

          {videos.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-extrabold">🎬 المراجعات</h3>
              {videos.map((v: any) => (
                <Link
                  key={v.id}
                  to="/videos/$videoId"
                  params={{ videoId: v.id }}
                  className="block rounded-xl bg-card p-3 shadow-card"
                >
                  <p className="font-bold">{v.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {[v.subjects?.name, v.youtube_links?.name].filter(Boolean).join(" · ")}
                  </p>
                </Link>
              ))}
            </section>
          )}

          {courses.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-extrabold">📚 الكورسات</h3>
              {courses.map((c) => (
                <Link
                  key={c.id}
                  to="/courses/$courseId"
                  params={{ courseId: c.id }}
                  className="block rounded-xl bg-card p-3 shadow-card"
                >
                  <p className="font-bold">{c.title}</p>
                  {c.description && (
                    <p className="line-clamp-2 text-xs text-muted-foreground">{c.description}</p>
                  )}
                </Link>
              ))}
            </section>
          )}

          {teachers.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-extrabold">🎬 المدرسون</h3>
              {teachers.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-card p-3 shadow-card"
                >
                  <div>
                    <p className="font-bold">{t.name}</p>
                    <p className="text-xs text-muted-foreground">{t.subject}</p>
                  </div>
                  <Button asChild size="sm" variant="destructive">
                    <a href={t.url ?? undefined} target="_blank" rel="noreferrer">
                      القناة
                    </a>
                  </Button>
                </div>
              ))}
            </section>
          )}

          {anns.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-extrabold">📢 الإعلانات</h3>
              {anns.map((a) => (
                <Link
                  key={a.id}
                  to="/announcements"
                  className="block rounded-xl bg-card p-3 shadow-card"
                >
                  <p className="font-bold">{a.title}</p>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{a.content}</p>
                </Link>
              ))}
            </section>
          )}

          {verses.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-extrabold">🕌 آيات قرآنية</h3>
              {verses.map((v) => (
                <Link key={v.id} to="/quran" className="block rounded-xl bg-card p-3 shadow-card">
                  <p className="line-clamp-2 text-sm font-semibold">{v.text}</p>
                  <p className="text-xs text-muted-foreground">{v.ref}</p>
                </Link>
              ))}
            </section>
          )}

          {hadiths.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-extrabold">📖 أحاديث</h3>
              {hadiths.map((h) => (
                <Link key={h.id} to="/hadith" className="block rounded-xl bg-card p-3 shadow-card">
                  <p className="line-clamp-2 text-sm font-semibold">{h.text}</p>
                  <p className="text-xs text-muted-foreground">{h.ref}</p>
                </Link>
              ))}
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
