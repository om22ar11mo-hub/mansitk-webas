import { Link, useLocation, useRouter } from "@tanstack/react-router";
import { Home, BookOpen, MessagesSquare, Headphones, User, Bell, Settings, LogOut, NotebookPen, Sparkles, Film, Bot, X, Library, KeyRound, Search, PlayCircle, Paperclip, Target, Plus, MoonStar, Hand } from "lucide-react";
import { SUPPORT_WHATSAPP } from "@/lib/consts";
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BottomNavG4 } from "@/components/g4/BottomNavG4";
import { useDesignTheme } from "@/lib/design-theme";
// Both are dialogs that are closed on load. Loading them lazily keeps the Radix
// Select chunk (~37KB gzip) out of the first-paint path.
const QuickNotes = lazy(() =>
  import("@/components/QuickNotes").then((m) => ({ default: m.QuickNotes })),
);
import { SavedElsewhereNotice } from "@/components/SavedElsewhereNotice";
import { GlassBackdrop } from "@/components/GlassBackdrop";
import { useUnreadAnnouncements } from "@/hooks/use-announcements-unread";
import { useAdminUnreadDMs } from "@/hooks/use-direct-messages";
import { usePresenceTracker } from "@/hooks/use-presence";
const TrackSetupModal = lazy(() =>
  import("@/components/TrackSetupModal").then((m) => ({ default: m.TrackSetupModal })),
);
import { InAppBanner } from "@/components/InAppBanner";
import { InstallButton, PwaTip } from "@/components/InstallPwa";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const TABS = [
  { to: "/", label: "الرئيسية", icon: Home },
  { to: "/library", label: "المكتبة", icon: BookOpen },
  { to: "/reviews", label: "مراجعات", icon: Film },
  { to: "/chat", label: "الدردشة", icon: MessagesSquare },
  { to: "/support", label: "الدعم", icon: Headphones },
  { to: "/notes", label: "ملاحظات", icon: NotebookPen },
  { to: "/account", label: "حسابي", icon: User },
] as const;

import { OfflineNotice } from "@/components/OfflineNotice";
import { ImpersonationBanner } from "@/components/ImpersonationBanner";

export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { design } = useDesignTheme();
  const [assistantOpen, setAssistantOpen] = useState(false);
  const isPublicBookPage = location.pathname.startsWith("/b/");
  const router = useRouter();
  const { profile, isAdmin, user, signOut, loading: authLoading } = useAuth();
  const { count: unreadCount } = useUnreadAnnouncements();
  const { count: adminDmsCount } = useAdminUnreadDMs(isAdmin);

  usePresenceTracker();

  // سحب بين التابات زي تليجرام: الصفحة بتتحرك مع الصباع وبعدين بتنقل للتاب اللي جنبه
  const swipeEl = useRef<HTMLDivElement | null>(null);
  const swipe = useRef({ x: 0, y: 0, lock: "" as "" | "h" | "v", dx: 0 });
  const SWIPE_ORDER = ["/", "/library", "/reviews", "/chat", "/account"];

  const onSwipeStart = (e: React.TouchEvent) => {
    if (design !== "g4") return;
    const t = e.touches[0];
    swipe.current = { x: t.clientX, y: t.clientY, lock: "", dx: 0 };
  };
  const onSwipeMove = (e: React.TouchEvent) => {
    if (design !== "g4") return;
    const el = swipeEl.current;
    if (!el) return;
    const t = e.touches[0];
    const dx = t.clientX - swipe.current.x;
    const dy = t.clientY - swipe.current.y;
    if (!swipe.current.lock) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      swipe.current.lock = Math.abs(dx) > Math.abs(dy) * 1.3 ? "h" : "v";
    }
    if (swipe.current.lock !== "h") return;
    swipe.current.dx = dx;
    el.style.transition = "none";
    el.style.transform = `translate3d(${dx * 0.85}px,0,0)`;
  };
  // الشريط السفلي: الضغط المطول بيحرّك المحتوى (مش الشريط)
  const onNavDrag = (dx: number) => {
    const el = swipeEl.current;
    if (!el) return;
    el.style.transition = "none";
    el.style.transform = `translate3d(${dx * 0.85}px,0,0)`;
  };
  const onNavDragEnd = (dx: number) => {
    swipe.current = { x: 0, y: 0, lock: "h", dx };
    onSwipeEnd();
  };

  const onSwipeEnd = () => {
    if (design !== "g4") return;
    const el = swipeEl.current;
    if (!el) return;
    const dx = swipe.current.dx;
    swipe.current = { x: 0, y: 0, lock: "", dx: 0 };
    const idx = SWIPE_ORDER.indexOf(location.pathname);
    // في الواجهة العربية: السحب لليسار يودّي للتاب اللي بعده
    const nextIdx = dx < 0 ? idx + 1 : idx - 1;
    const go = idx >= 0 && Math.abs(dx) > 64 && nextIdx >= 0 && nextIdx < SWIPE_ORDER.length;
    el.style.transition = "transform 240ms cubic-bezier(.22,.61,.36,1)";
    if (go) {
      el.style.transform = `translate3d(${dx < 0 ? -1 : 1}px * 0,0,0)`;
      el.style.transform = `translate3d(${dx < 0 ? -window.innerWidth : window.innerWidth}px,0,0)`;
      window.setTimeout(() => {
        el.style.transition = "none";
        el.style.transform = "translate3d(0,0,0)";
        void router.navigate({ to: SWIPE_ORDER[nextIdx] });
      }, 170);
    } else {
      el.style.transform = "translate3d(0,0,0)";
    }
  };

  return (
    <div className="min-h-screen min-w-0 overflow-x-clip pb-[calc(5rem+env(safe-area-inset-bottom))] lg:flex lg:pb-0">
      {/* خلفية الزجاج — بتتحوّل غامق مع الثيم */}
      {design === "g4" && <GlassBackdrop />}
      {/* سايدبار الديسكتوب — الموبايل والتابلت بيفضلوا بشريط التنقل تحت */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:gap-1 lg:border-e lg:border-border lg:bg-card/70 lg:px-3 lg:py-5">
        <p className="mb-3 px-2 text-lg font-extrabold text-foreground">منصتك</p>
        <nav aria-label="تنقل سطح المكتب" className="flex flex-col gap-1">
          {TABS.map((tab) => {
            const active = location.pathname === tab.to;
            const Icon = tab.icon;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors",
                  active
                    ? "bg-primary/15 text-primary ring-1 ring-primary/30"
                    : "text-muted-foreground hover:bg-surface hover:text-foreground",
                )}
              >
                <Icon className="size-5 shrink-0" />
                {tab.label}
              </Link>
            );
          })}
          <Link
            to="/study"
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
          >
            <Sparkles className="size-5 shrink-0" />
            مساعد الدراسة
          </Link>
          <Link
            to="/ai"
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
          >
            <Bot className="size-5 shrink-0" />
            أبو العريف
          </Link>
          {isAdmin && (
            <Link
              to="/admin"
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
            >
              <Settings className="size-5 shrink-0" />
              لوحة التحكم
            </Link>
          )}
        </nav>
        <div className="mt-auto flex items-center gap-2 px-2 pt-4">
          <ThemeToggle />
          {user && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="خروج"
              onClick={async () => {
                await signOut();
                router.navigate({ to: "/auth" });
              }}
              className="size-9 rounded-full"
            >
              <LogOut className="size-4" />
            </Button>
          )}
        </div>
      </aside>
      <div className="min-w-0 flex-1">
      {/* الشاشة بتحكم على نفسها: بتظهر لو فيه حقل ناقص، وبتفتح كمان من زرار «بياناتي الدراسية» */}
      {!authLoading && !!user && !!profile && (
          <Suspense fallback={null}>
            <TrackSetupModal />
          </Suspense>
        )}
      {/* صفحات الكتب العامة بتيجي من لينك واتساب — منعرضش فيها إعلانات أو تنبيهات */}
      {!isPublicBookPage && design !== "g4" && <InAppBanner />}
      <ImpersonationBanner />
      <OfflineBanner />
      <OfflineNotice />

      {design === "g4" ? (
        <header
        className="g4-appheader sticky top-0 z-30 px-4 py-2.5"
        onClick={(e) => {
          if (!assistantOpen) return;
          const t = e.target as HTMLElement;
          if (t.closest("[data-assistant-panel]") || t.closest("[data-assistant-toggle]")) return;
          setAssistantOpen(false);
        }}
      >
          <div className="mx-auto flex max-w-3xl items-center justify-between md:max-w-5xl lg:max-w-6xl">
            <img
              src="/img/logo-mono-white-trim.png"
              alt="منصتك"
              className="h-9 w-auto select-none"
              draggable={false}
            />
            <div className="flex items-center gap-2">
              <Link to="/announcements" aria-label="الإعلانات" className="g4-hbtn relative">
                <Bell className="size-5 text-[#1d5557]" />
                {unreadCount > 0 && (
                  <span className="g4-hdot">{unreadCount > 9 ? "9+" : unreadCount}</span>
                )}
              </Link>
              <InstallButton variant="g4" />
              <button
                type="button"
                data-assistant-toggle
                onClick={() => setAssistantOpen((v) => !v)}
                aria-label={assistantOpen ? "إغلاق الاختصارات" : "فتح الاختصارات السريعة"}
                aria-expanded={assistantOpen}
                className="g4-hbtn"
              >
                {assistantOpen ? (
                  <X className="size-5 text-[#1d5557]" />
                ) : (
                  <Sparkles className="size-5 text-[#1d5557]" />
                )}
              </button>
            </div>
          </div>
          {assistantOpen && <AssistantPanel onClose={() => setAssistantOpen(false)} />}
        </header>
      ) : (
      <header className="sticky top-0 z-30 bg-header-gradient px-4 py-3 shadow-card">

        <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 md:max-w-5xl lg:max-w-6xl">
          <Link to="/account" aria-label="حسابي" className="col-start-2 row-start-1 shrink-0">
            <span className="flex size-10 items-center justify-center overflow-hidden rounded-full border-2 border-primary-foreground/40 bg-primary-foreground/15 text-lg font-bold text-primary-foreground">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="صورتي" className="size-full object-cover" />
              ) : (
                (profile?.name?.[0] ?? "؟")
              )}
            </span>
          </Link>
          <div className="col-start-1 row-start-1 min-w-0">
            <h1 className="truncate text-lg font-extrabold leading-tight text-primary-foreground">
              منصتك
            </h1>
          </div>
          <div className="col-span-2 flex min-w-0 items-center gap-2 border-t border-primary-foreground/15 pt-2">
            {/* باب الأدمن بقى في «حسابي» بس — مفيش أي مدخل إداري ظاهر في الهيدر */}
            <Link
              to="/announcements"
              aria-label={unreadCount > 0 ? `الإعلانات، ${unreadCount} جديد` : "الإعلانات"}
              className="relative flex size-10 items-center justify-center rounded-full bg-primary-foreground/15 text-primary-foreground hover:bg-primary-foreground/25 transition-colors"
            >
              <Bell className="size-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-extrabold leading-5 text-destructive-foreground shadow-card">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </Link>
            <InstallButton variant="header" />
            <ThemeToggle />
            {user && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="خروج"
                onClick={async () => {
                  await signOut();
                  router.navigate({ to: "/auth" });
                }}
                className="size-10 rounded-full bg-primary-foreground/15 text-primary-foreground hover:bg-primary-foreground/25 hover:text-primary-foreground"
              >
                <LogOut className="size-5" />
              </Button>
            )}
          </div>
        </div>
      </header>
      )}
      {!isPublicBookPage && <PwaTip />}

      <div
        ref={swipeEl}
        onTouchStart={onSwipeStart}
        onTouchMove={onSwipeMove}
        onTouchEnd={onSwipeEnd}
        style={{ touchAction: "pan-y" }}
        className="will-change-transform"
      >
        <main className="mx-auto w-full max-w-3xl px-4 py-4 md:max-w-5xl md:px-6 lg:max-w-6xl lg:px-8 lg:py-6">
          {!isPublicBookPage && design === "g4" && <InAppBanner inline />}
          {/* تنبيه «عندك كتب على جهاز تاني» — بقى جوه المحتوى مش عايم فوقه */}
          <SavedElsewhereNotice />
          {children}
        </main>
      </div>

      {design !== "g4" && <FloatingSpeedDial />}

      {/* شريط التنقل السفلي متناسق ومرن دون تداخل */}
      {design === "g4" ? (
        <BottomNavG4
          pathname={location.pathname}
          onNavigate={(to) => void router.navigate({ to })}
          onDrag={onNavDrag}
          onDragEnd={onNavDragEnd}
        />
      ) : (
      <nav
        aria-label="التنقل الرئيسي"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 pb-[max(0.4rem,env(safe-area-inset-bottom))] shadow-card backdrop-blur lg:hidden"
      >
        <ul className="mx-auto flex max-w-3xl items-center justify-between px-1.5 py-1 md:max-w-5xl">
          {TABS.map((tab) => {
            const active = location.pathname === tab.to;
            const featured = tab.to === "/reviews";
            const Icon = tab.icon;
            return (
              <li key={tab.to} className="flex-1 min-w-0 text-center">
                <Link
                  to={tab.to}
                  className={cn(
                    "flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 px-0.5 text-[9px] sm:text-xs font-bold transition-all",
                    featured
                      ? active
                        ? "bg-chart-2 text-chart-2-foreground shadow-card"
                        : "bg-chart-2/15 text-chart-2 ring-1 ring-chart-2/30 hover:bg-chart-2/25"
                      : active
                        ? "text-primary bg-primary/10 shadow-xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/30"
                  )}
                >
                  <Icon className={cn("size-4.5 sm:size-5 shrink-0", active && !featured && "text-primary scale-105")} />
                  <span className="truncate w-full text-center leading-tight">{tab.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      )}
      </div>
    </div>
  );
}

/** لوحة الاختصارات في الثيم الجديد — شريط نازل تحت الهيدر، صلب من غير تعتيم */
function AssistantPanel({ onClose }: { onClose: () => void }) {
  const { isAdmin } = useAuth();
  const [showNotes, setShowNotes] = useState(false);
  const startY = useRef(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const rowCls =
    "flex w-full items-center gap-3 rounded-xl bg-[#fdf8ec] px-3 py-2.5 text-right text-[13.5px] font-bold text-[#2a2018] shadow-[0_2px_8px_rgba(42,32,24,.12)]";
  const iconCls = "grid size-8 shrink-0 place-items-center rounded-lg text-white";

  return (
    <>
      {showNotes && (
        <Suspense fallback={null}>
          <QuickNotes open={showNotes} onClose={() => setShowNotes(false)} />
        </Suspense>
      )}
      <div
        data-assistant-panel
        className="absolute inset-x-0 top-full z-40 border-t-2 border-b border-[#a63d22]/60 border-b-[#c8b092] bg-[#efe3cd] shadow-[0_22px_38px_-14px_rgba(42,32,24,.6)] animate-in slide-in-from-top-2 fade-in duration-200"
        onTouchStart={(e) => {
          startY.current = e.touches[0].clientY;
        }}
        onTouchEnd={(e) => {
          const end = e.changedTouches[0]?.clientY ?? startY.current;
          if (startY.current - end > 24) onClose();
        }}
      >
        <div className="mx-auto max-w-3xl px-4 pb-4 pt-3 md:max-w-5xl lg:max-w-6xl">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[13px] font-extrabold text-[#2a2018]">اختصارات سريعة</p>
            <button
              type="button"
              onClick={onClose}
              aria-label="قفل الاختصارات"
              className="grid size-8 place-items-center rounded-full bg-[#efe3cd] text-[#4a3626] active:scale-95"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className={isAdmin ? "grid gap-1.5 sm:grid-cols-3 lg:grid-cols-4" : "grid gap-1.5 sm:grid-cols-3"}>
            <Link to="/ai" onClick={onClose} className={rowCls}>
              <span className={`${iconCls} bg-[#a63d22]`}>
                <Bot className="size-4" />
              </span>
              أبو العريف ✨
            </Link>
            <button
              type="button"
              onClick={() => {
                setShowNotes(true);
                onClose();
              }}
              className={rowCls}
            >
              <span className={`${iconCls} bg-[#c9a227]`}>
                <NotebookPen className="size-4" />
              </span>
              ملاحظة سريعة
            </button>
            <a
              href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent("السلام عليكم، محتاج مساعدة في منصتك 👋")}`}
              target="_blank"
              rel="noreferrer"
              onClick={onClose}
              className={rowCls}
            >
              <span className={`${iconCls} bg-emerald-600`}>
                <Headphones className="size-4" />
              </span>
              واتساب الدعم
            </a>
            {isAdmin && (
              <Link to="/admin" onClick={onClose} className={rowCls}>
                <span className={`${iconCls} bg-purple-600`}>
                  <Settings className="size-4" />
                </span>
                لوحة الإدارة
              </Link>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function FloatingSpeedDial() {
  const { design } = useDesignTheme();
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (design !== "g4") {
      setHidden(false);
      return;
    }
    let raf = 0;
    const check = () => {
      const fab = document.querySelector(".mtk-fab");
      if (!fab) return;
      const f = fab.getBoundingClientRect();
      let clash = false;
      document.querySelectorAll("main h1, main h2, main h3, main a, main button, main img").forEach((h) => {
        const r = h.getBoundingClientRect();
        if (r.bottom > f.top - 8 && r.top < f.bottom + 8 && r.right > f.left - 8 && r.left < f.right + 8) clash = true;
      });
      setHidden(clash);
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    const t = window.setInterval(check, 900);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.clearInterval(t);
      cancelAnimationFrame(raf);
    };
  }, [design]);
  const [open, setOpen] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const { isAdmin } = useAuth();

  return (
    <>
      {showNotes && (
        <Suspense fallback={null}>
          <QuickNotes open={showNotes} onClose={() => setShowNotes(false)} />
        </Suspense>
      )}

      <div className={`mtk-fab fixed bottom-[4.5rem] left-3 z-40 flex flex-col items-center gap-2 transition-opacity duration-200 ${hidden ? "pointer-events-none opacity-0" : ""}`}>
        {open && (
          <div className="flex flex-col items-center gap-2 transition-all duration-300 animate-in fade-in slide-in-from-bottom-4">
            {isAdmin && (
              <Link
                to="/admin"
                onClick={() => setOpen(false)}
                title="لوحة الإدارة والتحكم"
                className="flex size-10 items-center justify-center rounded-full bg-purple-600 text-white shadow-lg transition-transform hover:scale-110 active:scale-95 ring-2 ring-purple-400"
              >
                <Settings className="size-4.5" />
              </Link>
            )}

            <button
              type="button"
              onClick={() => {
                setShowNotes(true);
                setOpen(false);
              }}
              title="ملاحظة سريعة"
              className="flex size-10 items-center justify-center rounded-full bg-amber-500 text-white shadow-lg transition-transform hover:scale-110 active:scale-95"
            >
              <NotebookPen className="size-4.5" />
            </button>

            <Link
              to="/ai"
              onClick={() => setOpen(false)}
              title="أبو العريف ✨"
              className="flex size-10 items-center justify-center rounded-full bg-gradient-to-tr from-primary to-accent text-white shadow-lg transition-transform hover:scale-110 active:scale-95 ring-2 ring-primary/30"
            >
              <Bot className="size-4.5" />
            </Link>

            <a
              href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent("السلام عليكم، محتاج مساعدة في منصتك 👋")}`}
              target="_blank"
              rel="noreferrer"
              title="واتساب الدعم"
              className="flex size-10 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg transition-transform hover:scale-110 active:scale-95"
            >
              <Headphones className="size-4.5" />
            </a>
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-label={open ? "إغلاق القائمة" : "فتح القائمة السريعة"}
          className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl transition-transform hover:scale-105 active:scale-95"
        >
          {open ? <X className="size-5" /> : <Sparkles className="size-5" />}
        </button>
      </div>
    </>
  );
}

/** الإيموجي اللي كان بيتحط جنب عنوان القسم — بقى أيقونة حقيقية من lucide. */
const SECTION_ICONS: Record<string, ComponentType<{ className?: string; strokeWidth?: number }>> = {
  "📚": Library,
  "📕": BookOpen,
  "📖": BookOpen,
  "🎬": Film,
  "📝": NotebookPen,
  "🔑": KeyRound,
  "🔎": Search,
  "▶️": PlayCircle,
  "📎": Paperclip,
  "🎯": Target,
  "➕": Plus,
  "🕌": MoonStar,
  "🤟": Hand,
};

export function SectionTitle({ title, hint, icon }: { title: string; hint?: string; icon?: ReactNode }) {
  const Ico = typeof icon === "string" ? SECTION_ICONS[icon.trim()] : undefined;
  return (
    <div className="mb-3 flex items-baseline justify-between">
      <h3 className="text-base font-bold text-foreground flex items-center gap-1.5">
        {Ico ? (
          <Ico className="size-4 shrink-0 text-primary" strokeWidth={2} />
        ) : typeof icon === "string" ? (
          <span>{icon}</span>
        ) : (
          icon
        )}
        {title}
      </h3>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

export function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border py-12 text-center text-muted-foreground">
      <p className="text-sm font-medium">{text}</p>
    </div>
  );
}


/** شريط صغير بيقول إن مفيش نت — الشاشة شغالة بآخر نسخة محفوظة. */
export function OfflineBanner() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  if (online) return null;
  let last: { id: string; title: string } | null = null;
  try {
    const raw = localStorage.getItem("mansitk_last_book");
    if (raw) last = JSON.parse(raw);
  } catch {
    last = null;
  }
  return (
    <div className="mx-4 mt-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-center text-[11px] text-amber-200">
      <p>مفيش نت دلوقتي — بتشوف آخر نسخة محفوظة. أول ما الاتصال يرجع هيتحدث لوحده.</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {last?.id && (
          <a
            href={`/read/${last.id}`}
            className="rounded-lg bg-amber-500/25 px-3 py-1.5 font-bold text-amber-100"
          >
            افتح آخر كتاب{last.title ? `: ${last.title.slice(0, 24)}` : ""}
          </a>
        )}
        <a href="/offline" className="rounded-lg bg-amber-500/15 px-3 py-1.5 font-bold text-amber-100">
          اللي حمّلته
        </a>
      </div>
    </div>
  );
}
