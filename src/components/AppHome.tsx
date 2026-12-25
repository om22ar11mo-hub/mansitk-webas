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

      {/* المساعد أول حاجة وبعدين الأدوات وبعدين المكتبة */}
      <Link
        to="/ai"
        className="mb-3 block rounded-3xl bg-welcome-gradient p-5 shadow-card transition-transform active:scale-[0.99]"
      >
        <p className="text-lg font-extrabold text-primary-foreground">
          يا هلا بيك يا {profile?.name ?? "بطل"}! 👋
        </p>
        <p className="mt-1 text-sm text-primary-foreground/85">
          اسأل «أبو العريف» في أي مادة، أو صوّر صفحة من كتابك وأنا أشرحهالك.
        </p>
        <span className="mt-3 inline-flex items-center gap-1 rounded-xl bg-secondary px-3 py-2 text-sm font-bold text-secondary-foreground">
          افتح المساعد ←
        </span>
      </Link>

      <div className="mb-4 flex gap-2">
        <Link
          to="/messages"
          className="relative flex flex-1 items-center justify-center gap-2 rounded-2xl bg-card px-3 py-2.5 text-sm font-bold shadow-card"
        >
          💬 رسايل الإدارة
          {dmCount > 0 && (
            <span className="flex size-5 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground">
              {dmCount > 9 ? "9+" : dmCount}
            </span>
          )}
        </Link>
        <Link
          to="/announcements"
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-card px-3 py-2.5 text-sm font-bold shadow-card"
        >
          📢 الإعلانات
        </Link>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Link
          to="/exam"
          className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-2xl bg-card p-3 text-center shadow-card transition-colors hover:bg-surface-2"
        >
          <span className="text-2xl">🎯</span>
          <span className="text-xs font-bold leading-tight">صحّح امتحانك</span>
        </Link>
        <Link
          to="/plant"
          className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-2xl bg-card p-3 text-center shadow-card transition-colors hover:bg-surface-2"
        >
          <span className="text-2xl">🌱</span>
          <span className="text-xs font-bold leading-tight">مساعد النبات</span>
        </Link>
        <Link
          to="/sign"
          className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-2xl bg-card p-3 text-center shadow-card transition-colors hover:bg-surface-2"
        >
          <span className="text-2xl">🤟</span>
          <span className="text-xs font-bold leading-tight">مترجم الإشارة</span>
        </Link>
        <Link
          to="/study"
          className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-2xl bg-card p-3 text-center shadow-card transition-colors hover:bg-surface-2"
        >
          <span className="text-2xl">📈</span>
          <span className="text-xs font-bold leading-tight">مساعد الدراسة</span>
        </Link>
      </div>

      <div className="mb-2 flex items-center justify-between">
        <p className="text-base font-extrabold">📚 المكتبة</p>
        <Link to="/library" className="text-xs font-bold text-primary">
          كل الأنواع ←
        </Link>
      </div>
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {[
          { to: "/library", label: "كتب" },
          { to: "/reviews", label: "مراجعات" },
          { to: "/library", label: "أبحاث" },
          { to: "/library", label: "ملخصات" },
          { to: "/reviews", label: "فيديوهات" },
        ].map((c) => (
          <Link
            key={c.label}
            to={c.to}
            className="shrink-0 rounded-full bg-card px-3.5 py-1.5 text-xs font-bold shadow-card"
          >
            {c.label}
          </Link>
        ))}
      </div>

      <SectionTitle icon="📕" title="أحدث الكتب" />
      {filtered.length === 0 ? (
        <EmptyState text="لا توجد كتب بعد" />
      ) : (
        <div className="mb-6 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((b) => (
            <Link key={b.id} to="/library" className="flex items-center gap-3 rounded-xl bg-card p-3 shadow-card">
              <FileText className="size-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="truncate font-bold">{b.title}</p>
                <p className="truncate text-xs text-muted-foreground">{b.subject}</p>
              </div>
            </Link>
          ))}
        </div>
      )}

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
