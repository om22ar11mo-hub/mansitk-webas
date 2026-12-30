import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { BookOpen, Film, Home, MessageCircle, User } from "lucide-react";

const TABS = [
  { to: "/", label: "الرئيسية", icon: Home },
  { to: "/library", label: "المكتبة", icon: BookOpen },
  { to: "/reviews", label: "مراجعات", icon: Film },
  { to: "/chat", label: "الدردشة", icon: MessageCircle },
  { to: "/account", label: "حسابي", icon: User },
] as const;

/**
 * شريط سفلي عائم بحواف دائرية وخط تحت العنصر النشط.
 * ضغطة عادية = تنقل. ضغط مطول + سحب = تنقل للتاب اللي جنبه بحركة ناعمة مع الصباع.
 */
export function BottomNavG4({ pathname, onNavigate }: { pathname: string; onNavigate?: (to: string) => void }) {
  const [drag, setDrag] = useState<{ from: number; dx: number } | null>(null);
  const holdTimer = useRef<number | null>(null);
  const start = useRef({ x: 0, index: -1, active: false });

  function clearHold() {
    if (holdTimer.current !== null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  }

  function onTouchStart(e: React.TouchEvent, index: number) {
    start.current = { x: e.touches[0].clientX, index, active: false };
    clearHold();
    // الضغط المطول: بعد ٢٢٠ مللي بنبدأ نسحب التابات مع الصباع
    holdTimer.current = window.setTimeout(() => {
      start.current.active = true;
      setDrag({ from: index, dx: 0 });
    }, 220);
  }

  function onTouchMove(e: React.TouchEvent) {
    if (!start.current.active) return;
    const dx = e.touches[0].clientX - start.current.x;
    setDrag({ from: start.current.index, dx });
  }

  function onTouchEnd() {
    clearHold();
    const active = start.current.active;
    const dx = drag?.dx ?? 0;
    const from = start.current.index;
    start.current.active = false;
    setDrag(null);
    if (!active) return; // ضغطة عادية → اللينك بيتصرف لوحده
    // في العربية: السحب لليسار يودّي للتاب اللي بعده
    const target = dx < -40 ? from + 1 : dx > 40 ? from - 1 : -1;
    if (target >= 0 && target < TABS.length) onNavigate?.(TABS[target].to);
  }

  const shift = drag ? Math.max(-70, Math.min(70, drag.dx * 0.35)) : 0;

  return (
    <nav aria-label="التنقل الرئيسي" className="g4-bottomnav fixed inset-x-0 bottom-0 z-30 lg:hidden">
      <ul
        className="g4-navpill"
        style={{
          transform: shift ? `translateX(${shift}px)` : undefined,
          transition: drag ? "none" : "transform 220ms cubic-bezier(.22,.61,.36,1)",
        }}
      >
        {TABS.map((t, i) => {
          const active = pathname === t.to;
          const Icon = t.icon;
          const near = drag ? Math.max(0, 1 - Math.abs((drag.from + (drag.dx < 0 ? 1 : -1)) - i)) : 0;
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
                className={active ? "g4-navitem g4-navitem--on" : "g4-navitem"}
                style={near > 0 && !active ? { color: "var(--primary)", opacity: 0.55 + near * 0.45 } : undefined}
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
