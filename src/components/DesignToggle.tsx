import { useDesignTheme } from "@/lib/design-theme";

/** سويتش شكل المنصة: القديم (الحالي) ↔ الجديد. الاختيار بيتحفظ على الجهاز. */
export function DesignToggle({ className = "" }: { className?: string }) {
  const { design, setDesign } = useDesignTheme();
  return (
    <div
      role="group"
      aria-label="شكل المنصة"
      className={`flex items-center gap-1 rounded-full bg-primary-foreground/15 p-1 ${className}`}
    >
      <button
        type="button"
        onClick={() => setDesign("classic")}
        aria-pressed={design === "classic"}
        className={`rounded-full px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
          design === "classic"
            ? "bg-primary-foreground text-primary"
            : "text-primary-foreground/80 hover:text-primary-foreground"
        }`}
      >
        الحالي
      </button>
      <button
        type="button"
        onClick={() => setDesign("g4")}
        aria-pressed={design === "g4"}
        className={`rounded-full px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
          design === "g4"
            ? "bg-[#a63d22] text-[#fff6ea]"
            : "text-primary-foreground/80 hover:text-primary-foreground"
        }`}
      >
        الجديد
      </button>
    </div>
  );
}
