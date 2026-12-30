// شريط أدوات مساعد الدراسة: مستطيل صغير أفقي، بيبان منه اتنين بس،
// وفيه سهمين للتنقل، ولما تدوس عليه بينزل قائمة بالأربعة.
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, ChevronDown, Target, TrendingDown, Sprout, Camera } from "lucide-react";

const TOOLS = [
  { to: "/exam", icon: Target, label: "صحّح امتحانك" },
  { to: "/weaknesses", icon: TrendingDown, label: "نقاط ضعفي" },
  { to: "/plant", icon: Sprout, label: "مساعد النبات" },
  { to: "/ai", icon: Camera, label: "شرح بالكاميرا" },
] as const;

export function StudyToolsStrip() {
  const [start, setStart] = useState(0);
  const [open, setOpen] = useState(false);
  const visible = [TOOLS[start % TOOLS.length], TOOLS[(start + 1) % TOOLS.length]];

  return (
    <div className="mt-3">
      <div className="flex items-center gap-1 rounded-2xl bg-card p-1.5 shadow-card">
        <button
          type="button"
          aria-label="اللي قبل"
          onClick={() => setStart((s) => (s - 1 + TOOLS.length) % TOOLS.length)}
          className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-surface text-foreground"
        >
          <ChevronRight className="size-4" />
        </button>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-surface px-2"
        >
          {visible.map((t) => (
            <span key={t.to} className="flex min-w-0 items-center gap-1">
              <t.icon className="size-3.5 shrink-0" strokeWidth={2} />
              <span className="truncate text-[11px] font-bold">{t.label}</span>
            </span>
          ))}
          <ChevronDown className={`size-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>

        <button
          type="button"
          aria-label="اللي بعد"
          onClick={() => setStart((s) => (s + 1) % TOOLS.length)}
          className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-surface text-foreground"
        >
          <ChevronLeft className="size-4" />
        </button>
      </div>

      {open && (
        <div className="mt-1.5 space-y-1 rounded-2xl bg-card p-1.5 shadow-card">
          {TOOLS.map((t) => (
            <Link
              key={t.to}
              to={t.to}
              onClick={() => setOpen(false)}
              className="flex min-h-9 items-center gap-2 rounded-xl bg-surface px-3 text-xs font-bold"
            >
              <t.icon className="size-3.5 shrink-0" strokeWidth={2} />
              <span>{t.label}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
