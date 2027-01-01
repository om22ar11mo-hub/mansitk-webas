import { Link } from "@tanstack/react-router";
import { useRef } from "react";
import { BookOpen, Film, Home, MessageCircle, User } from "lucide-react";

const TABS = [
  { to: "/", label: "الرئيسية", icon: Home },
  { to: "/library", label: "المكتبة", icon: BookOpen },
  { to: "/reviews", label: "مراجعات", icon: Film },
  { to: "/chat", label: "الدردشة", icon: MessageCircle },
  { to: "/account", label: "حسابي", icon: User },
] as const;

/**
 * شريط سفلي عائم. الضغط المطول على أيقونة «الرئيسية» + سحب لبرّه بيفتح درج التنقل،
 * والدرج بيتحرك مع الصباع ١:١ (من غير تنعيم) ويثبت بـspring قصير — إحساس تليجرام.
 * الضغط العادي على أي تاب بيتنقّل عادي، ومفيش أي سحب من حرف الشاشة.
 */
export function BottomNavG4({
  pathname,
  onNavigate,
  onDrawerStart,
  onDrawerMove,
  onDrawerEnd,
}: {
  pathname: string;
  onNavigate?: (to: string) => void;
  /** بداية السحب بعد الضغط المطول على «الرئيسية» */
  onDrawerStart?: () => void;
  onDrawerMove?: (dx: number) => void;
  onDrawerEnd?: (dx: number) => void;
}) {
  const holdTimer = useRef<number | null>(null);
  const start = useRef({ x: 0, index: -1, active: false, dx: 0 });
  const suppressClick = useRef(false);

  function clearHold() {
    if (holdTimer.current !== null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  }

  function onTouchStart(e: React.TouchEvent, index: number) {
    // الضغط المطول متاح على أيقونة الرئيسية بس
    if (index !== 0) return;
    start.current = { x: e.touches[0].clientX, index, active: false, dx: 0 };
    clearHold();
    holdTimer.current = window.setTimeout(() => {
      start.current.active = true;
      suppressClick.current = true;
      navigator.vibrate?.(8);
      onDrawerStart?.();
    }, 170);
  }

  function onTouchMove(e: React.TouchEvent) {
    if (!start.current.active) {
      // اتحرك قبل ما الضغط المطول يكتمل → إلغاء
      if (holdTimer.current !== null) {
        const dx = Math.abs(e.touches[0].clientX - start.current.x);
        if (dx > 10) clearHold();
      }
      return;
    }
    const dx = e.touches[0].clientX - start.current.x;
    start.current.dx = dx;
    onDrawerMove?.(dx);
  }

  function onTouchEnd() {
    clearHold();
    if (!start.current.active) return;
    const dx = start.current.dx;
    start.current = { x: 0, index: -1, active: false, dx: 0 };
    onDrawerEnd?.(dx);
    // منع تنقّل اللينك بعد السحب
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 60);
  }

  return (
    <nav aria-label="التنقل الرئيسي" className="g4-bottomnav fixed inset-x-0 bottom-0 z-30 lg:hidden">
      <ul className="g4-navpill">
        {TABS.map((t, i) => {
          const active = pathname === t.to;
          const Icon = t.icon;
          return (
            <li key={t.to} className="flex min-w-0 flex-1">
              <Link
                to={t.to}
                aria-current={active ? "page" : undefined}
                draggable={false}
                onContextMenu={(e) => e.preventDefault()}
                onTouchStart={(e) => onTouchStart(e, i)}
                onTouchMove={onTouchMove}
                onTouchEnd={onTouchEnd}
                onTouchCancel={onTouchEnd}
                onClick={(e) => {
                  if (suppressClick.current) {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
                className={active ? "g4-navitem g4-navitem--on" : "g4-navitem"}
              >
                <Icon className="size-6" strokeWidth={active ? 2.6 : 2.1} aria-hidden />
                <span className="g4-navlabel">{t.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
