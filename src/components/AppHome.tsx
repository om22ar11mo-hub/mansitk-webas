import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { WelcomeModal } from "@/components/WelcomeModal";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { Search, FileText, Bell, BookOpen } from "lucide-react";
import { useUnreadDMs } from "@/hooks/use-direct-messages";
import { LazyAvatar } from "@/components/LazyAvatar";
import { PublicHome } from "@/components/PublicPages";
import { useDesignTheme } from "@/lib/design-theme";

const COVER = "https://www.mansitk.workers.dev/og-image.png";

const QUICK = [
  { to: "/ai", label: "أبو العريف", icon: "👾" },
  { to: "/study", label: "مساعد الدراسة", icon: "🎯" },
  { to: "/teachers", label: "المدرسين", icon: "👨‍🏫" },
  { to: "/reviews", label: "المراجعات", icon: "🎬" },
] as const;

const MINI = [
  { to: "/hadith", label: "أحاديث", icon: "📖" },
  { to: "/quran", label: "آيات", icon: "🕌" },
  { to: "/sign", label: "لغة الإشارة", icon: "🤟" },
  { to: "/support", label: "الدعم", icon: "🎧" },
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


export default function Home() {
  const { user, loading } = useAuth();
  if (!loading && !user) return <PublicHome />;
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const { count: dmCount } = useUnreadDMs(false);
  const { design } = useDesignTheme();

  const { data: books } = useQuery({
    queryKey: ["books", "latest"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("books")
        .select("id, title, subject, file_url, created_at")
        .order("created_at", { ascending: false })
        .limit(6);
      if (error) throw error;
      return data;
    },
  });

  const { data: totalBooks } = useQuery({
    queryKey: ["books", "count"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("books")
        .select("id", { count: "exact", head: true });
      if (error) throw error;
      return count ?? 0;
    },
  });

  const { data: teachers } = useQuery({
    queryKey: ["youtube_links"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("youtube_links")
        // Only the columns this screen shows: `select *` shipped ~47KB of unused fields.
        .select("id, name, subject, icon_url, url")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const filtered = (books ?? []).filter((b) =>
    q.trim() ? `${b.title} ${b.subject ?? ""}`.includes(q.trim()) : true,
  );

  return (
    <AppShell>
      <WelcomeModal name={profile?.name} />
      {design === "g4" ? (
        <div className="g4 -mx-4 md:-mx-6 lg:-mx-8">
        {/* ===== الهيدر التيل بحد مسنن طوبي ===== */}
        <div className="g4-header">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <div>
              <p className="text-[19px] font-extrabold leading-tight text-[#f7f1e6]">
                أهلاً يا {profile?.name?.split(" ")[0] ?? "بطل"} 👋
              </p>
              <p className="mt-1 text-[11.5px] font-semibold text-[#f7f1e6]/75">
                مكتبتك ومساعدك في مكان واحد
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link to="/announcements" className="g4-iconbtn text-lg" aria-label="الإعلانات">
                📢
              </Link>
              <Link
                to="/messages"
                className="g4-iconbtn relative text-lg"
                aria-label="الرسائل"
              >
                <Bell className="size-5" />
                {dmCount > 0 && (
                  <span className="absolute -left-1 -top-1 flex size-5 items-center justify-center rounded-full bg-[#a63d22] text-[10px] font-bold text-[#fff6ea]">
                    {dmCount > 9 ? "9+" : dmCount}
                  </span>
                )}
              </Link>
            </div>
          </div>

          <form
            className="relative mx-auto mt-3 max-w-5xl"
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
              className="h-11 w-full rounded-xl bg-[#fbf4e8] pr-9 pl-3 text-sm font-semibold text-[#2a2018] shadow-[0_2px_0_rgba(0,0,0,.18)] outline-none placeholder:font-medium placeholder:text-[#8b7a68]"
            />
          </form>
        </div>

        <div className="mx-auto max-w-5xl px-4 pb-8 pt-7 md:px-6 lg:px-8">
          {q.trim() && (
            <Link
              to="/search"
              search={{ q: q.trim() }}
              className="g4-card mb-4 block p-3 text-center text-sm font-bold text-[#a63d22]"
            >
              عرض كل نتائج «{q.trim()}» في المنصة
            </Link>
          )}

          {/* ===== أول حاجة وأوضح حاجة: المكتبة ===== */}
          <Link to="/library" className="g4-hero g4-tab relative block p-5 shadow-card md:p-6">
            <p className="text-[12px] font-bold tracking-wide text-[#f7f1e6]/70">
              المكتبة
            </p>
            <h1 className="mt-1 text-2xl font-extrabold leading-snug md:text-3xl">
              مكتبتك كاملة في مكان واحد
            </h1>
            <p className="mt-2 max-w-lg text-[13.5px] font-medium leading-8 text-[#f7f1e6]/80">
              {totalBooks ? `${totalBooks} كتاب وملف جاهزين` : "كتب وملفات جاهزة"}{" "}
              للقراءة والتحميل والحفظ على جهازك.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <span className="g4-btn text-sm">افتح المكتبة</span>
              {books?.[0]?.title && (
                <span className="max-w-[15rem] truncate rounded-xl bg-white/10 px-3 py-2 text-[12px] font-semibold text-[#f7f1e6]/85">
                  أحدث كتاب: {books[0].title}
                </span>
              )}
            </div>
          </Link>

          <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-[1.55fr_1fr] lg:items-start">
            {/* ===== أحدث الكتب ===== */}
            <section className="min-w-0">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="g4-title">أحدث الكتب</h2>
                <Link to="/library" className="text-[12.5px] font-bold text-[#a63d22]">
                  كل المكتبة
                </Link>
              </div>
              {filtered.length === 0 ? (
                <div className="g4-card p-4 text-center g4-small">لا توجد كتب بعد</div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
                  {filtered.slice(0, 5).map((b) => (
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
                      <span className="shrink-0 rounded-lg bg-[#a63d22] px-3 py-1.5 text-[12px] font-bold text-[#fff6ea]">
                        قراءة
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* ===== أدوات سريعة (أصغر من المكتبة) ===== */}
            <section className="min-w-0">
              <h2 className="g4-title mb-2.5">أدواتك</h2>
              <div className="grid grid-cols-4 gap-2">
                {QUICK.map((t) => (
                  <Link key={t.to} to={t.to} className="flex flex-col items-center gap-1.5">
                    <span className="grid size-12 place-items-center rounded-full bg-[#fbf4e8] text-[22px] shadow-[0_2px_0_rgba(42,32,24,.12)]">
                      {t.icon}
                    </span>
                    <span className="text-center text-[11px] font-bold leading-tight text-[#4a3626]">
                      {t.label}
                    </span>
                  </Link>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {MINI.map((t) => (
                  <Link key={t.to} to={t.to} className="g4-chip">
                    {t.icon} {t.label}
                  </Link>
                ))}
              </div>

              {(teachers ?? []).length > 0 && (
                <>
                  <h2 className="g4-title mb-2.5 mt-5">قنوات المدرسين</h2>
                  <div className="grid grid-cols-2 gap-2.5">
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
                            t.name.replace("مستر", "").trim()[0]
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
            </section>
          </div>

          <p className="g4-small mt-6 text-center">
            يا هلا بيك يا {profile?.name ?? "بطل"} — ركّز بقى وفكك من السرحان 👋
          </p>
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
