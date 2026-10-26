import { Link, useLocation, useRouter } from "@tanstack/react-router";
import {
  Home,
  BookOpen,
  MessagesSquare,
  Headphones,
  User,
  Bell,
  Settings,
  LogOut,
  NotebookPen,
  Sparkles,
  X,
} from "lucide-react";
import { SUPPORT_WHATSAPP } from "@/lib/consts";
import { useState, type ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { QuickNotes } from "@/components/QuickNotes";
import { useUnreadAnnouncements } from "@/hooks/use-announcements-unread";
import { usePresenceTracker } from "@/hooks/use-presence";
import { TrackSetupModal } from "@/components/TrackSetupModal";
import { InAppBanner } from "@/components/InAppBanner";
import { useSingleDevice } from "@/hooks/use-single-device";
import { Button } from "@/components/ui/button";

import { cn } from "@/lib/utils";


const TABS = [
  { to: "/", label: "الرئيسية", icon: Home },
  { to: "/library", label: "المكتبة", icon: BookOpen },
  { to: "/chat", label: "الدردشة", icon: MessagesSquare },
  { to: "/support", label: "الدعم", icon: Headphones },
  { to: "/notes", label: "ملاحظاتي", icon: NotebookPen },
  { to: "/account", label: "حسابي", icon: User },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const router = useRouter();
  const { profile, isAdmin, user, signOut } = useAuth();
  const { count: unreadCount } = useUnreadAnnouncements();
  useSingleDevice();
  usePresenceTracker();



  return (
    <div className="min-h-screen min-w-0 overflow-x-clip bg-background pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      <TrackSetupModal />
      <InAppBanner />

      <header className="sticky top-0 z-30 bg-header-gradient px-4 py-3 shadow-card">
        <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2">
          <Link to="/account" aria-label="حسابي" className="col-start-2 row-start-1 shrink-0">
            <span className="flex size-10 items-center justify-center overflow-hidden rounded-full border-2 border-primary-foreground/40 bg-primary-foreground/15 text-lg font-bold text-primary-foreground">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="صورتي" className="size-full object-cover" />
              ) : (
                (profile?.name?.[0] ?? "؟")
              )}
            </span>
          </Link>
          <h1 className="col-start-1 row-start-1 min-w-0 truncate text-lg font-extrabold text-primary-foreground">منصتك</h1>
          <div className="col-span-2 flex min-w-0 items-center gap-2 border-t border-primary-foreground/15 pt-2">
            {isAdmin && (
              <Link
                to="/admin"
                aria-label="لوحة الإدارة"
                className="flex size-10 items-center justify-center rounded-full bg-primary-foreground/15 text-primary-foreground"
              >
                <Settings className="size-5" />
              </Link>
            )}
            <Link
              to="/announcements"
              aria-label={unreadCount > 0 ? `الإعلانات، ${unreadCount} جديد` : "الإعلانات"}
              className="relative flex size-10 items-center justify-center rounded-full bg-primary-foreground/15 text-primary-foreground"
            >
              <Bell className="size-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-extrabold leading-5 text-destructive-foreground shadow-card">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </Link>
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

      <main className="mx-auto w-full min-w-0 max-w-3xl px-3 py-5 sm:px-5">{children}</main>

            {/* ========================================================= */}
      {/* الزر العائم الموحد الذكي (Speed Dial) — يجمع الواتساب والـ AI والنوته */}
      {/* ========================================================= */}
      <FloatingSpeedDial />

      <nav aria-label="التنقل الرئيسي" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-sidebar/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto grid max-w-3xl grid-cols-6">
          {TABS.map((t) => {
            const active = location.pathname === t.to;
            const Icon = t.icon;
            return (
              <Link
                key={t.to}
                to={t.to}
                className={cn(
                  "flex min-w-0 flex-col items-center gap-1 px-0.5 py-2 text-center text-[10px] font-semibold leading-tight transition-colors sm:text-xs",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <Icon className="size-5 shrink-0" />
                <span className="min-w-0">{t.label}</span>
                <span
                  className={cn("h-0.5 w-8 rounded-full", active ? "bg-primary" : "bg-transparent")}
                />
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export function SectionTitle({ icon, title, action }: { icon: string; title: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-lg font-extrabold text-foreground">
        {icon} {title}
      </h2>
      {action}
    </div>
  );
}

function FloatingSpeedDial() {
  const [open, setOpen] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const { isAdmin } = useAuth();

  return (
    <>
      {/* نافذة الملاحظات السريعة العائمة */}
      {showNotes && <QuickNotes open={showNotes} onClose={() => setShowNotes(false)} />}

      <div className="fixed bottom-20 left-4 z-40 flex flex-col items-center gap-2.5">
        {open && (
          <div className="flex flex-col items-center gap-2.5 transition-all duration-300 animate-in fade-in slide-in-from-bottom-4">
            {/* 1. زر مساعد الإدارة الذكي (خاص بالمشرفين فقط) */}
            {isAdmin && (
              <Link
                to="/admin"
                onClick={() => setOpen(false)}
                title="مساعد الإدارة ولوحة التحكم الذكية"
                className="flex size-11 items-center justify-center rounded-full bg-purple-600 text-white shadow-lg transition-transform hover:scale-110 active:scale-95 ring-2 ring-purple-400"
              >
                <Sparkles className="size-5" />
              </Link>
            )}

            {/* 2. زر الملاحظات السريعة */}
            <button
              type="button"
              onClick={() => {
                setShowNotes(true);
                setOpen(false);
              }}
              title="ملاحظاتي السريعة"
              className="flex size-11 items-center justify-center rounded-full bg-amber-500 text-white shadow-lg transition-transform hover:scale-110 active:scale-95"
            >
              <NotebookPen className="size-5" />
            </button>

            {/* 3. زر المساعد الذكي للطلاب */}
            <Link
              to="/ai"
              onClick={() => setOpen(false)}
              title="المساعد الذكي «فطين»"
              className="flex size-11 items-center justify-center rounded-full bg-gradient-to-tr from-primary to-accent text-white shadow-lg transition-transform hover:scale-110 active:scale-95"
            >
              <Bot className="size-5" />
            </Link>

            {/* 4. زر واتساب */}
            <a
              href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent("السلام عليكم، محتاج مساعدة في منصتك 👋")}`}
              target="_blank"
              rel="noreferrer"
              title="تواصل مع الإدارة واتساب"
              className="flex size-11 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform hover:scale-110 active:scale-95"
            >
              <svg viewBox="0 0 24 24" className="size-5 fill-white" aria-hidden="true">
                <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.38-1.47-.88-.78-1.48-1.75-1.65-2.05-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.75-.72 2-1.41.25-.69.25-1.28.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.79-1.31l-.34-.2-3.56.93.95-3.47-.22-.36a9.38 9.38 0 0 1-1.44-5.01c0-5.18 4.22-9.4 9.42-9.4a9.35 9.35 0 0 1 6.65 2.76 9.32 9.32 0 0 1 2.75 6.65c0 5.18-4.22 9.41-9.41 9.41M20.52 3.55A11.32 11.32 0 0 0 12.05 0C5.78 0 .68 5.1.67 11.37c0 2 .53 3.96 1.53 5.69L.57 24l7.1-1.86a11.36 11.36 0 0 0 5.43 1.38h.01c6.27 0 11.37-5.1 11.38-11.37a11.3 11.3 0 0 0-3.32-8.05" />
              </svg>
            </a>
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen(!open)}
          className={`flex size-13 items-center justify-center rounded-full shadow-2xl transition-all duration-300 ${
            open ? "bg-destructive text-destructive-foreground rotate-90" : "bg-primary text-primary-foreground hover:scale-105"
          }`}
          aria-label={open ? "إغلاق القائمة" : "فتح الأدوات المساعدة"}
        >
          {open ? <X className="size-6" /> : <Sparkles className="size-6 animate-pulse" />}
        </button>
      </div>
    </>
  );
}

export function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border py-10 text-muted-foreground">
      <BookOpen className="size-8 opacity-60" />
      <p className="text-sm">{text}</p>
    </div>
  );
}
