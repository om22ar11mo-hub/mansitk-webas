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
} from "lucide-react";
import { SUPPORT_WHATSAPP } from "@/lib/consts";
import type { ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { QuickNotes } from "@/components/QuickNotes";
import { useUnreadAnnouncements } from "@/hooks/use-announcements-unread";
import { usePresenceTracker } from "@/hooks/use-presence";
import { TrackSetupModal } from "@/components/TrackSetupModal";
import { InAppBanner } from "@/components/InAppBanner";
import { useSingleDevice } from "@/hooks/use-single-device";
import { useUnreadDMs } from "@/hooks/use-direct-messages";
import { MessageCircle } from "lucide-react";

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
  const { count: dmCount } = useUnreadDMs();
  usePresenceTracker();



  return (
    <div className="min-h-screen bg-background pb-24">
      <TrackSetupModal />
      <InAppBanner />

      <header className="sticky top-0 z-30 bg-header-gradient px-4 pt-4 pb-4 shadow-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <div className="flex items-center gap-2">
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
            <Link
              to="/messages"
              aria-label="رسايل الإدارة"
              className="relative flex size-10 items-center justify-center rounded-full bg-primary-foreground/15 text-primary-foreground"
            >
              <MessageCircle className="size-5" />
              {dmCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-extrabold leading-5 text-destructive-foreground">{dmCount}</span>
              )}
            </Link>
            <Link
              to="/notes"
              aria-label="ملاحظاتي الخاصة"
              className="flex size-10 items-center justify-center rounded-full bg-primary-foreground/15 text-primary-foreground"
            >
              <NotebookPen className="size-5" />
            </Link>
            <ThemeToggle />
            {user && (

              <button
                aria-label="خروج"
                onClick={async () => {
                  await signOut();
                  router.navigate({ to: "/auth" });
                }}
                className="flex size-10 items-center justify-center rounded-full bg-primary-foreground/15 text-primary-foreground"
              >
                <LogOut className="size-5" />
              </button>
            )}
          </div>

          <h1 className="text-lg font-extrabold text-primary-foreground">منصتك</h1>

          <Link to="/account" aria-label="حسابي">
            <span className="flex size-11 items-center justify-center overflow-hidden rounded-full border-2 border-primary-foreground/40 bg-primary-foreground/15 text-lg font-bold text-primary-foreground">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="صورتي" className="size-full object-cover" />
              ) : (
                (profile?.name?.[0] ?? "؟")
              )}
            </span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-5">{children}</main>

      {/* ملاحظة سريعة — زر عائم فوق زر واتساب يفتح فوق الصفحة الحالية */}
      <QuickNotes />

      {/* زر واتساب الإدارة — ثابت في جنب الشاشة */}
      <a
        href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent("السلام عليكم، محتاج مساعدة في منصتك 👋")}`}
        target="_blank"
        rel="noreferrer"
        aria-label="تواصل مع الإدارة على واتساب"
        className="fixed bottom-24 left-4 z-40 flex size-13 items-center justify-center rounded-full bg-[#25D366] p-3 shadow-card transition-transform hover:scale-105"
      >
        <svg viewBox="0 0 24 24" className="size-7 fill-white" aria-hidden="true">
          <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.38-1.47-.88-.78-1.48-1.75-1.65-2.05-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.75-.72 2-1.41.25-.69.25-1.28.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.79-1.31l-.34-.2-3.56.93.95-3.47-.22-.36a9.38 9.38 0 0 1-1.44-5.01c0-5.18 4.22-9.4 9.42-9.4a9.35 9.35 0 0 1 6.65 2.76 9.32 9.32 0 0 1 2.75 6.65c0 5.18-4.22 9.41-9.41 9.41M20.52 3.55A11.32 11.32 0 0 0 12.05 0C5.78 0 .68 5.1.67 11.37c0 2 .53 3.96 1.53 5.69L.57 24l7.1-1.86a11.36 11.36 0 0 0 5.43 1.38h.01c6.27 0 11.37-5.1 11.38-11.37a11.3 11.3 0 0 0-3.32-8.05" />
        </svg>
      </a>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-sidebar/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl">
          {TABS.map((t) => {
            const active = location.pathname === t.to;
            const Icon = t.icon;
            return (
              <Link
                key={t.to}
                to={t.to}
                className={cn(
                  "flex flex-1 flex-col items-center gap-1 py-2.5 text-xs font-semibold transition-colors",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <Icon className="size-5" />
                {t.label}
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

export function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border py-10 text-muted-foreground">
      <BookOpen className="size-8 opacity-60" />
      <p className="text-sm">{text}</p>
    </div>
  );
}
