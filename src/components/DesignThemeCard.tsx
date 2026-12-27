import { Check } from "lucide-react";
import { useDesignTheme, type DesignId } from "@/lib/design-theme";

const OPTIONS: { id: DesignId; title: string; desc: string; swatch: string[] }[] = [
  {
    id: "classic",
    title: "الشكل الحالي",
    desc: "التصميم الأزرق اللي المنصة ماشية بيه",
    swatch: ["#1e3a8a", "#3b82f6", "#f1f5f9"],
  },
  {
    id: "g4",
    title: "الشكل الجديد",
    desc: "كريمي وتيل وطوبي — الرئيسية والمكتبة",
    swatch: ["#1d5557", "#a63d22", "#f6ecdc"],
  },
];

/** اختيار شكل المنصة — بيتحفظ على الجهاز ويفضل زي ما اختاره المستخدم */
export function DesignThemeCard() {
  const { design, setDesign } = useDesignTheme();

  return (
    <div className="mt-4 rounded-2xl bg-card p-4 shadow-card">
      <p className="text-sm font-bold">🎨 شكل المنصة</p>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
        اختار الشكل اللي يريحك. الاختيار بيتحفظ على الجهاز، والشكل الحالي هو الافتراضي.
      </p>
      <div className="mt-3 space-y-2">
        {OPTIONS.map((o) => {
          const on = design === o.id;
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => setDesign(o.id)}
              aria-pressed={on}
              className={`flex w-full items-center gap-3 rounded-xl p-3 text-right transition-colors ${
                on
                  ? "bg-primary/10 ring-2 ring-primary"
                  : "bg-surface hover:bg-surface-2 ring-1 ring-border"
              }`}
            >
              <span className="flex shrink-0 gap-1">
                {o.swatch.map((c) => (
                  <span
                    key={c}
                    className="size-4 rounded-full border border-black/10"
                    style={{ backgroundColor: c }}
                  />
                ))}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold">{o.title}</span>
                <span className="block text-[11px] text-muted-foreground">{o.desc}</span>
              </span>
              {on && (
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
                  <Check className="size-4" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
