// مفتاح الفاتح/الغامق بشكل الزجاج — مطابق للفيديو المرجعي:
// تراك شفاف ضبابي، ومقبض بيتسحب بالصباع (مش ضغطة): بيمشي مع الإصبع ١:١،
// وبيقلب الثيم لما يعدّي النص، والخلفية بتعمل crossfade وهي بتعدّي.
import { useCallback, useEffect, useRef, useState } from "react";

const KEY = "ibda2-theme";
const TRAVEL = 122; // مسافة المقبض داخل التراك بالبكسل

/** الموقع بيستخدم كلاس .dark للوحة الفاتحة (تسمية قديمة)، فبنقرا الحالة الفعلية. */
function isLightNow() {
  if (typeof document === "undefined") return true;
  return document.documentElement.classList.contains("dark");
}

function applyTheme(light: boolean) {
  const root = document.documentElement;
  root.classList.toggle("dark", light);
  root.classList.toggle("light", !light);
  try {
    localStorage.setItem(KEY, light ? "dark" : "light");
  } catch {
    /* التخزين مقفول — بنكمل */
  }
}

export function GlassThemeSwitch({ className = "" }: { className?: string }) {
  const [light, setLight] = useState(true);
  const [ready, setReady] = useState(false);
  /** موضع المقبض 0 = فاتح (يمين) … 1 = غامق (شمال) */
  const [pos, setPos] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef({ active: false, startX: 0, startPos: 0, crossed: false });

  useEffect(() => {
    const nowLight = isLightNow();
    setLight(nowLight);
    setPos(nowLight ? 0 : 1);
    setReady(true);
  }, []);

  const setThemeFromPos = useCallback((p: number) => {
    const nextLight = p < 0.5;
    setLight((prev) => {
      if (prev !== nextLight) applyTheme(nextLight);
      return nextLight;
    });
  }, []);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { active: true, startX: e.clientX, startPos: pos, crossed: pos >= 0.5 };
    setDragging(true);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current.active) return;
    // السحب في اتجاه الشمال بيزوّد القيمة (زي الفيديو: الفاتح يمين والغامق شمال)
    const p = Math.min(1, Math.max(0, drag.current.startPos + (drag.current.startX - e.clientX) / TRAVEL));
    setPos(p);
    const nowDark = p >= 0.5;
    if (nowDark !== drag.current.crossed) {
      drag.current.crossed = nowDark;
      // القلب بيحصل وهو بيعدّي النص بالظبط
      setThemeFromPos(p);
    }
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current.active) return;
    drag.current.active = false;
    setDragging(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    // ما فيش قلب غير لما يعدّي النص — وبعدها بيتثبت على أقرب ناحية
    const snap = pos >= 0.5 ? 1 : 0;
    setPos(snap);
    setThemeFromPos(snap);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const next = pos >= 0.5 ? 0 : 1;
      setPos(next);
      setThemeFromPos(next);
    }
  }

  return (
    <div
      role="switch"
      tabIndex={0}
      aria-checked={light}
      aria-label={light ? "الوضع الفاتح" : "الوضع الغامق"}
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Number(pos.toFixed(2))}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
      className={`glass relative flex h-[54px] w-[176px] touch-none select-none items-center overflow-hidden rounded-full p-[5px] ${className}`}
      style={{
        transition: "background-color var(--dur-cross) var(--ease-out)",
        cursor: dragging ? "grabbing" : "grab",
      }}
    >
      {/* المقبض — موضعه من pos، وبيتحرك مع الصباع من غير أي تنعيم وقت السحب */}
      <span
        aria-hidden="true"
        className="absolute top-[5px] grid size-[44px] place-items-center rounded-[16px]"
        style={{
          right: `${5 + pos * TRAVEL}px`,
          background: pos < 0.5 ? "rgba(255,255,255,.75)" : "rgba(255,255,255,.16)",
          boxShadow:
            pos < 0.5
              ? "0 6px 16px -6px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.95)"
              : "0 8px 20px -6px rgba(0,0,0,.7), inset 0 1px 0 rgba(255,255,255,.3)",
          backdropFilter: "blur(10px) saturate(160%)",
          WebkitBackdropFilter: "blur(10px) saturate(160%)",
          transition: dragging
            ? "background-color var(--dur-cross) var(--ease-out)"
            : "right var(--dur-expand) var(--ease-spring), background-color var(--dur-cross) var(--ease-out)",
        }}
      >
        {/* هالة خفيفة ورا الأيقونة */}
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-[16px]"
          style={{
            background:
              pos < 0.5
                ? "radial-gradient(circle at 50% 45%, rgba(255,255,255,.9), transparent 65%)"
                : "radial-gradient(circle at 50% 45%, rgba(255,255,255,.35), transparent 65%)",
            transition: "background var(--dur-cross) var(--ease-out)",
          }}
        />
        {pos < 0.5 ? (
          <svg viewBox="0 0 24 24" className="relative size-[19px]" fill="none" stroke="#2a2018" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="12" cy="12" r="4.2" />
            <path d="M12 3.2v1.9M12 18.9v1.9M3.2 12h1.9M18.9 12h1.9M5.7 5.7l1.35 1.35M16.95 16.95l1.35 1.35M18.3 5.7l-1.35 1.35M7.05 16.95L5.7 18.3" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="relative size-[19px]" fill="none" stroke="#f6ecdc" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20.5 14.6A8.6 8.6 0 0 1 9.4 3.5a8.6 8.6 0 1 0 11.1 11.1Z" />
          </svg>
        )}
      </span>

      {/* النص: بيظهر على الناحية التانية من المقبض، زي الفيديو */}
      <span
        className="pointer-events-none absolute inset-y-0 flex items-center text-[15px] font-semibold"
        style={{
          [pos < 0.5 ? "left" : "right"]: "60px",
          color: "var(--glass-ink)",
          transition: "opacity var(--dur-cross) var(--ease-out)",
        }}
      >
        {pos < 0.5 ? "Light" : "Dark"}
      </span>
      {!ready && <span className="sr-only">…</span>}
    </div>
  );
}
