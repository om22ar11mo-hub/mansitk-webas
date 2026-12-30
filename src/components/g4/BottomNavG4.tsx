import { Link } from "@tanstack/react-router";
import { BookOpen, Film, Home, MessageCircle, User } from "lucide-react";

const TABS = [
  { to: "/", label: "الرئيسية", icon: Home },
  { to: "/library", label: "المكتبة", icon: BookOpen },
  { to: "/reviews", label: "مراجعات", icon: Film },
  { to: "/chat", label: "الدردشة", icon: MessageCircle },
  { to: "/account", label: "حسابي", icon: User },
] as const;

/** شريط سفلي عائم بحواف دائرية وخط تحت العنصر النشط — ألوانه من توكنز الثيم */
export function BottomNavG4({ pathname }: { pathname: string }) {
  return (
    <nav aria-label="التنقل الرئيسي" className="g4-bottomnav fixed inset-x-0 bottom-0 z-30 lg:hidden">
      <ul className="g4-navpill">
        {TABS.map((t) => {
          const active = pathname === t.to;
          const Icon = t.icon;
          return (
            <li key={t.to} className="flex min-w-0 flex-1">
              <Link
                to={t.to}
                aria-current={active ? "page" : undefined}
                draggable={false}
                onContextMenu={(e) => e.preventDefault()}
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
