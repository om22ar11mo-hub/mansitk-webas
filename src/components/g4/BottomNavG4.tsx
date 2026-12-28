import { Link } from "@tanstack/react-router";

const TABS = [
  { to: "/", label: "الرئيسية", icon: "🏠" },
  { to: "/library", label: "المكتبة", icon: "📚" },
  { to: "/reviews", label: "مراجعات", icon: "🎬" },
  { to: "/chat", label: "الدردشة", icon: "💬" },
  { to: "/account", label: "حسابي", icon: "👤" },
] as const;

/** شريط التنقل السفلي للثيم الجديد — بني دافي والعنصر النشط كارت طالع لفوق */
export function BottomNavG4({ pathname }: { pathname: string }) {
  return (
    <nav aria-label="التنقل الرئيسي" className="g4-bottomnav fixed inset-x-0 bottom-0 z-30 lg:hidden">
      <ul className="mx-auto flex max-w-3xl items-end justify-between gap-1 px-2 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1.5">
        {TABS.map((t) => {
          const active = pathname === t.to;
          return (
            <li key={t.to} className="flex min-w-0 flex-1 justify-center">
              <Link to={t.to} className={active ? "g4-navitem g4-navitem--on" : "g4-navitem"}>
                <span className="g4-navicon" aria-hidden>{t.icon}</span>
                <span className="g4-navlabel">{t.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
