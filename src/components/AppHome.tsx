import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import {
  Search,
  FileText,
  Bell,
  BookOpen,
  Library,
  Bot,
  Target,
  GraduationCap,
  NotebookPen,
  BookMarked,
  MoonStar,
  Hand,
  MessageCircle,
  Plus,
  Sparkles,
  Mic,
  PenLine,
} from "lucide-react";
import { useUnreadDMs } from "@/hooks/use-direct-messages";
import { LazyAvatar } from "@/components/LazyAvatar";
import { PublicHome } from "@/components/PublicPages";
import { CompanionCard } from "@/components/CompanionCard";
import { DhikrBar } from "@/components/DhikrBar";

import { useDesignTheme } from "@/lib/design-theme";

const COVER = "https://www.mansitk.workers.dev/og-image.png";

const BIG = [
  { to: "/library", label: "المكتبة", icon: Library },
  { to: "/ai", label: "أبو العريف", icon: Bot },
  { to: "/study", label: "مساعد الدراسة", icon: Target },
  { to: "/teachers", label: "المدرسين", icon: GraduationCap },
] as const;

const MATERIAL_SUGGESTIONS = ["الفيزياء", "الكيمياء", "الأحياء", "الرياضيات"] as const;

const MINI = [
  { to: "/notes", label: "ملاحظاتي", icon: NotebookPen },
  { to: "/hadith", label: "أحاديث", icon: BookMarked },
  { to: "/quran", label: "آيات", icon: MoonStar },
  { to: "/sign", label: "لغة الإشارة", icon: Hand },
] as const;




const TILES = [
  // الأهم الأول: رسايل الإدارة والمساعد ومساعد الدراسة (أدوات الدراسة بقت جوه /study بس)
  { to: "/messages", label: "رسايل الإدارة", icon: "💬", cls: "bg-accent/20 text-accent" },
  { to: "/announcements", label: "الإعلانات", icon: "📢", cls: "bg-warning/20 text-warning" },
  { to: "/ai", label: "أبو العريف ✨", icon: "👾", cls: "bg-primary/25 text-primary ring-2 ring-primary/40 animate-pulse" },
  { to: "/study", label: "مساعد الدراسة 🎯", icon: "🎯", cls: "bg-success/20 text-success ring-2 ring-success/30" },
  { to: "/sign", label: "مترجم لغة الإشارة 🤟", icon: "🤟", cls: "bg-chart-1/20 text-chart-1 ring-2 ring-chart-1/30" },
  { to: "/library", label: "مكتبة الملفات", icon: "📚", cls: "bg-accent/20 text-accent" },
  { to: "/teachers", label: "المدرسون المميزون", icon: "👨‍🏫", cls: "bg-chart-1/20 text-chart-1" },
  { to: "/quran", label: "آيات قرآنية", icon: "🕌", cls: "bg-success/20 text-success" },
  { to: "/hadith", label: "أحاديث شريفة", icon: "📖", cls: "bg-primary/25 text-primary" },
  { to: "/support", label: "الدعم الفني", icon: "🎧", cls: "bg-destructive/20 text-destructive" },
] as const;


type HomeBook = {
  id: string;
  title: string;
  subject: string | null;
  pages: number | null;
  created_at: string;
};

export default function Home({ initialBooks }: { initialBooks?: HomeBook[] } = {}) {
  const { user, loading } = useAuth();
  if (!loading && !user) return <PublicHome />;
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const { count: dmCount } = useUnreadDMs(false);
  const { design } = useDesignTheme();

  const { data: books } = useQuery({
    queryKey: ["books", "latest"],
    // بنبدأ بكتب الصفحة اللي جت من السيرفر (نفس الشكل) عشان الرئيسية تترسم فورًا
    // وبعدها بنجيب أحدث نسخة في الخلفية.
    initialData: initialBooks && initialBooks.length > 0 ? initialBooks.slice(0, 6) : undefined,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("books")
        .select("id, title, subject, created_at, pages")
        .order("created_at", { ascending: false })
        .limit(6);
      if (error) throw error;
      return data;
    },
  });

  // مواد الطالب اللي ضافها في «شات المواد»
  const { data: mySubjects } = useQuery({
    queryKey: ["subject-chats", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("subject_chats")
        .select("subject")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data as { subject: string }[]) ?? [];
    },
  });

  const { data: teachers } = useQuery({
    queryKey: ["youtube_links"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("youtube_links")
        // Only the columns this screen shows: `select *` shipped ~47KB of unused fields.
        .select("id, name, subject, icon_url, url")
        .order("created_at", { ascending: false })
        // الصفحة بتعرض ٤ قنوات بس — مش محتاجين نجيب القايمة كلها
        .limit(8);
      if (error) throw error;
      return data;
    },
  });

  const filtered = (books ?? []).filter((b) =>
    q.trim() ? `${b.title} ${b.subject ?? ""}`.includes(q.trim()) : true,
  );

  return (
    <AppShell>
      {design === "g4" ? (
        <div className="g4 -mx-4 md:-mx-6 lg:-mx-8">
        <div className="mx-auto max-w-5xl px-4 pb-8 pt-6 md:px-6 lg:px-8">
          <form
            className="relative"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim()) void navigate({ to: "/search", search: { q: q.trim() } });
            }}
          >
            <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#6b5a4b]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ابحث في المنصة كلها…"
              className="h-12 w-full rounded-xl bg-[#fbf4e8] pr-9 pl-3 text-sm font-semibold text-[#2a2018] shadow-[0_2px_0_rgba(42,32,24,.12)] outline-none placeholder:font-medium placeholder:text-[#8b7a68]"
            />
          </form>

          {/* اختصارات سريعة — مفيش أي مدخل لتثبيت التطبيق على الموقع */}
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("mtk:assistant"))}
              className="g4-btn g4-btn--ghost flex-1 px-3 py-2 text-[12px]"
            >
              <Sparkles className="size-4" /> اختصارات سريعة
            </button>
          </div>

          {q.trim() && (
            <Link
              to="/search"
              search={{ q: q.trim() }}
              className="g4-card mt-3 block p-3 text-center text-sm font-bold text-[#a63d22]"
            >
              عرض كل نتائج «{q.trim()}» في المنصة
            </Link>
          )}

          {/* مكان كارت الذكر محجوز بارتفاعه النهائي — النص بيوصل بعد البروفايل،
              فلو ما حجزناش المكان الصفحة بتقفز لما يظهر */}
          <div className="min-h-[152px]">
            <DhikrBar />
          </div>

          {books?.[0] && (
            <Link
              to="/read/$bookId"
              params={{ bookId: books[0].id }}
              className="g4-hero mt-4 flex items-end justify-between gap-3 p-5"
            >
              <div className="min-w-0 flex-1 text-right">
                <p className="text-[11.5px] font-bold text-[#f7f1e6]/70">كمّل من مكانك</p>
                <p className="mt-1 line-clamp-2 text-[22px] font-extrabold leading-[1.35] text-white">
                  {books[0].title}
                </p>
                <p className="mt-1.5 text-[11.5px] font-semibold text-[#dfd8c9]/85">
                  {books[0].pages ? `صفحة ١ من ${books[0].pages}` : books[0].subject}
                </p>
                <div className="mt-4 flex justify-start">
                  <span className="g4-btn text-[14px]">
                    <BookOpen className="size-4" /> قراءة
                  </span>
                </div>
              </div>
              <img src="/img/plant.svg" alt="" className="mb-1 w-[30%] max-w-[118px] shrink-0" />
            </Link>
          )}

          <div className="mt-4 grid grid-cols-2 gap-[11px] lg:grid-cols-4">
            {BIG.map((t) => (
              <Link
                key={t.to}
                to={t.to}
                className="g4-card flex min-h-[114px] flex-col items-center justify-center gap-2 p-3.5 text-center"
              >
                <span className="grid size-11 place-items-center rounded-2xl bg-[#1d5557]/10 text-[#1d5557]">
                  <t.icon className="size-6" strokeWidth={1.9} />
                </span>
                <span className="text-[17px] font-extrabold text-[#2a2018]">{t.label}</span>
              </Link>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-4 gap-2">
            {MINI.map((t) => (
              <Link key={t.to} to={t.to} className="flex flex-col items-center gap-1.5">
                <span className="grid size-14 place-items-center rounded-full bg-[#fbf4e8] text-[#1d5557] shadow-[0_4px_10px_rgba(42,32,24,.12)]">
                  <t.icon className="size-6" strokeWidth={1.9} />
                </span>
                <span className="text-center text-[11.5px] font-bold leading-tight text-[#4a3626]">
                  {t.label}
                </span>
              </Link>
            ))}
          </div>

          <CompanionCard />

          {/* شات المواد: نفس شكل شبكة الرئيسية — ٤ مربعات للمواد، وتحتها ٤ دوائر سريعة */}
          <div className="mb-2.5 mt-6 flex items-center justify-between">
            <h2 className="g4-title">شات المواد</h2>
            <Link to="/subjects" className="text-[12.5px] font-bold text-[#a63d22]">
              كل المواد
            </Link>
          </div>
          <p className="g4-small mb-2.5">اسأل أو اشرح — وأنا معاك.</p>
          <div className="grid grid-cols-2 gap-[11px] lg:grid-cols-4">
            {MATERIAL_SUGGESTIONS.slice(0, 4).map((m, i) => {
              const mine = (mySubjects ?? [])[i]?.subject;
              const label = mine ?? m;
              return (
                <Link
                  key={label}
                  to="/subjects"
                  className="g4-card flex min-h-[104px] flex-col items-center justify-center gap-1.5 p-3 text-center"
                >
                  <span className="grid size-11 place-items-center rounded-2xl bg-[#1d5557]/10 text-[#1d5557]">
                    {mine ? <MessageCircle className="size-6" strokeWidth={1.9} /> : <Plus className="size-6" strokeWidth={1.9} />}
                  </span>
                  <span className="line-clamp-2 text-[14px] font-extrabold text-[#2a2018]">{label}</span>
                  <span className="text-[10.5px] font-bold text-[#8b7a68]">{mine ? "افتح الشات" : "ضيفها وابدأ"}</span>
                </Link>
              );
            })}
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2">
            {[
              { icon: Mic, label: "اشرح بالمايك" },
              { icon: Plus, label: "أضف مادة" },
              { icon: PenLine, label: "صحّح لي" },
              { icon: Target, label: "اختبرني" },
            ].map((t) => (
              <Link key={t.label} to="/subjects" className="flex flex-col items-center gap-1.5">
                <span className="grid size-14 place-items-center rounded-full bg-[#fbf4e8] text-[#1d5557] shadow-[0_4px_10px_rgba(42,32,24,.12)]">
                  <t.icon className="size-6" strokeWidth={1.9} />
                </span>
                <span className="text-center text-[11.5px] font-bold leading-tight text-[#4a3626]">{t.label}</span>
              </Link>
            ))}
          </div>

          <div className="mb-2.5 mt-6 flex items-center justify-between">
            <h2 className="g4-title">أحدث الكتب</h2>
            <Link to="/library" className="text-[12.5px] font-bold text-[#a63d22]">
              كل المكتبة
            </Link>
          </div>
          {filtered.length === 0 ? (
            <div className="g4-card g4-small p-4 text-center">لا توجد كتب بعد</div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {filtered.slice(0, 6).map((b) => (
                <Link
                  key={b.id}
                  to="/read/$bookId"
                  params={{ bookId: b.id }}
                  className="g4-card flex min-w-0 items-center gap-3 p-3"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e8ddc9] text-[#1d5557]">
                    <BookOpen className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 block text-[13.5px] font-bold leading-snug text-[#2a2018]">
                      {b.title}
                    </span>
                    <span className="g4-small block">{b.subject}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}

          {(teachers ?? []).length > 0 && (
            <>
              <h2 className="g4-title mb-2.5 mt-6">قنوات المدرسين</h2>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(teachers ?? []).slice(0, 4).map((t) => (
                  <Link
                    key={t.id}
                    to="/teachers/$teacherId"
                    params={{ teacherId: t.id }}
                    className="g4-card flex min-w-0 flex-col items-center gap-1.5 p-3 text-center"
                  >
                    <span className="flex size-12 items-center justify-center overflow-hidden rounded-full bg-[#e8ddc9] text-lg font-bold text-[#1d5557]">
                      {t.icon_url ? (
                        <LazyAvatar src={t.icon_url} alt={t.subject ?? t.name} />
                      ) : (
                        <BookOpen className="size-5" />
                      )}
                    </span>
                    <span className="max-w-full break-words text-[12px] font-bold leading-tight text-[#2a2018]">
                      {t.name}
                    </span>
                    <span className="g4-small">{t.subject}</span>
                  </Link>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      ) : (
      <>
      <form
        className="relative mb-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) void navigate({ to: "/search", search: { q: q.trim() } });
        }}
      >
        <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث في المنصة كلها..."
          className="pr-9"
        />
        <Button type="submit" className="sr-only">
          بحث
        </Button>
      </form>
      {q.trim() && (
        <Link
          to="/search"
          search={{ q: q.trim() }}
          className="mb-4 block rounded-xl bg-card p-3 text-center text-sm font-bold text-primary shadow-card"
        >
          عرض كل نتائج «{q.trim()}» في المنصة
        </Link>
      )}

      <div className="mb-5 rounded-2xl bg-welcome-gradient p-4 shadow-card">
        <p className="text-lg font-extrabold text-primary-foreground">
          يا هلا بيك يا {profile?.name ?? "بطل"}! 👋
        </p>
        <p className="mt-1 text-sm text-primary-foreground/85">ركز بقى وفكك من السرحان، المذاكرة مستنياك 🫵🏻</p>
        <Button asChild variant="secondary" size="sm" className="mt-3">
          <Link to="/library">ابدأ الآن</Link>
        </Button>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5">
        {TILES.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            className="relative flex min-h-28 min-w-0 flex-col items-center justify-center gap-2 rounded-lg bg-card p-3 text-center shadow-card transition-colors hover:bg-surface-2"
          >
            <span className={`flex size-12 items-center justify-center rounded-xl text-2xl ${t.cls}`}>
              {t.icon}
            </span>
            <span className="text-xs font-semibold leading-tight">{t.label}</span>
            {t.to === "/messages" && dmCount > 0 && <span className="absolute left-2 top-2 flex size-5 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground">{dmCount > 9 ? "9+" : dmCount}</span>}
          </Link>
        ))}
      </div>

      <SectionTitle icon="📕" title="أحدث الكتب" />
      {filtered.length === 0 ? (
        <EmptyState text="لا توجد كتب بعد" />
      ) : (
        <div className="mb-6 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((b) => (
            <Link
              key={b.id}
              to="/library"
              className="flex items-center gap-3 rounded-xl bg-card p-3 shadow-card"
            >
              <FileText className="size-5 text-primary" />
              <div>
                <p className="font-bold">{b.title}</p>
                <p className="text-xs text-muted-foreground">{b.subject}</p>
              </div>
            </Link>
          ))}
        </div>
      )}

      <Link
        to="/reviews"
        className="mb-4 flex items-center justify-between rounded-2xl bg-card p-4 shadow-card"
      >
        <div>
          <p className="font-extrabold">🎬 المراجعات</p>
          <p className="text-xs text-muted-foreground">فيديوهات ومراجعات المدرسين مع ملفاتها</p>
        </div>
        <span className="text-sm font-bold text-primary">افتح</span>
      </Link>

      <Link
        to="/sign"
        className="mb-4 flex items-center justify-between rounded-2xl bg-card p-4 shadow-card"
      >
        <div>
          <p className="font-extrabold">🤟 مترجم لغة الإشارة</p>
          <p className="text-xs text-muted-foreground">ورّي إيدك للكاميرا وطلّع الكلام نص مسموع</p>
        </div>
        <span className="text-sm font-bold text-primary">افتح</span>
      </Link>

      <SectionTitle icon="🎬" title="قنوات المدرسين" />
      {(teachers ?? []).length === 0 ? (
        <EmptyState text="لا توجد قنوات بعد" />
      ) : (
        <div className="grid grid-cols-1 gap-3 min-[390px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
          {(teachers ?? []).map((t) => (
            <div key={t.id} className="flex min-w-0 flex-col items-center gap-2 rounded-lg bg-card p-3 text-center">
              <span className="flex size-14 items-center justify-center overflow-hidden rounded-full bg-primary/25 text-xl font-bold text-primary">
                {t.icon_url ? (
                  <LazyAvatar src={t.icon_url} alt={t.subject} />
                ) : (
                  t.name.replace("مستر", "").trim()[0]
                )}
              </span>

              <p className="max-w-full break-words text-xs font-bold leading-tight">{t.name}</p>
              <p className="text-[11px] text-muted-foreground">{t.subject}</p>
              <Button asChild size="sm" className="h-auto min-h-9 w-full whitespace-normal py-1 text-xs">
                <Link to="/teachers/$teacherId" params={{ teacherId: t.id }}>
                  الكورسات والملفات
                </Link>
              </Button>
              <Button asChild size="sm" variant="destructive" className="min-h-9 w-full text-xs">
                <a href={t.url ?? undefined} target="_blank" rel="noreferrer">
                  القناة
                </a>
              </Button>
            </div>
          ))}
        </div>
      )}
      </>
      )}
    </AppShell>
  );
}
