import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { WelcomeModal } from "@/components/WelcomeModal";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { Search, FileText } from "lucide-react";
import { useUnreadDMs } from "@/hooks/use-direct-messages";
import { LazyAvatar } from "@/components/LazyAvatar";
import { PublicHome } from "@/components/PublicPages";

const COVER = "https://www.mansitk.workers.dev/og-image.png";



const TILES = [
  // الأهم الأول: رسايل الإدارة والمساعد ومساعد الدراسة
  { to: "/messages", label: "رسايل الإدارة", icon: "💬", cls: "bg-accent/20 text-accent" },
  { to: "/announcements", label: "الإعلانات", icon: "📢", cls: "bg-warning/20 text-warning" },
  { to: "/ai", label: "أبو العريف ✨", icon: "👾", cls: "bg-primary/25 text-primary ring-2 ring-primary/40 animate-pulse" },
  { to: "/study", label: "مساعد الدراسة 🎯", icon: "🎯", cls: "bg-success/20 text-success ring-2 ring-success/30" },
  { to: "/sign", label: "مترجم لغة الإشارة 🤟", icon: "🤟", cls: "bg-chart-1/20 text-chart-1 ring-2 ring-chart-1/30" },
  { to: "/plant", label: "مساعد النبات 🌱", icon: "🌱", cls: "bg-success/20 text-success ring-2 ring-success/30" },
  { to: "/exam", label: "صحّح امتحانك 🎯", icon: "🎯", cls: "bg-warning/20 text-warning ring-2 ring-warning/30" },
  { to: "/weaknesses", label: "نقاط ضعفي 🎯", icon: "🎯", cls: "bg-destructive/20 text-destructive" },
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
    </AppShell>
  );
}
