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
import { useUnreadAnnouncements, useAnnouncementToast } from "@/hooks/use-announcements-unread";
import { usePresenceTracker } from "@/hooks/use-presence";
import { TrackSetupModal } from "@/components/TrackSetupModal";

import { cn } from "@/lib/utils";


const TABS = [
  { to: "/", label: "الرئيسية", icon: Home },
  { to: "/library", label: "المكتبة", icon: BookOpen },
  { to: "/chat", label: "الدردشة", icon: MessagesSquare },
  { to: "/support", label: "الدعم", icon: Headphones },
  { to: "/account", label: "حسابي", icon: User },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const router = useRouter();
  const { profile, isAdmin, user, signOut } = useAuth();
  const { count: unreadCount } = useUnreadAnnouncements();
  useAnnouncementToast();
  usePresenceTracker();



  return (
    <div className="min-h-screen bg-background pb-24">
      <TrackSetupModal />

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

          <h1 className="text-lg font-extrabold text-primary-foreground">🚀 ابدأ للتعلم</h1>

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
