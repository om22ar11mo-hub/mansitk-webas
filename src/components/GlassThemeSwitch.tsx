// مفتاح الفاتح/الغامق بشكل الزجاج — مطابق للفيديو المرجعي:
// تراك شفاف ضبابي، مقبض زجاجي بيتزحلق بسبرينج، والنص Light/Dark جوه التراك.
import { useEffect, useState } from "react";

const KEY = "ibda2-theme";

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

  useEffect(() => {
    setLight(isLightNow());
    setReady(true);
  }, []);

  function toggle() {
    const next = !light;
    setLight(next);
    applyTheme(next);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      role="switch"
      aria-checked={light}
      aria-label={light ? "الوضع الفاتح" : "الوضع الغامق"}
      className={`glass glass-press relative flex h-[54px] w-[176px] items-center overflow-hidden rounded-full p-[5px] ${className}`}
      style={{ transition: "background-color var(--dur-cross) var(--ease-out)" }}
    >
      {/* المقبض */}
      <span
        aria-hidden="true"
        className="absolute top-[5px] grid size-[44px] place-items-center rounded-[16px]"
        style={{
          right: light ? "5px" : "127px",
          background: light ? "rgba(255,255,255,.75)" : "rgba(255,255,255,.16)",
          boxShadow: light
            ? "0 6px 16px -6px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.95)"
            : "0 8px 20px -6px rgba(0,0,0,.7), inset 0 1px 0 rgba(255,255,255,.3)",
          backdropFilter: "blur(10px) saturate(160%)",
          WebkitBackdropFilter: "blur(10px) saturate(160%)",
          transition: "right var(--dur-expand) var(--ease-spring), background-color var(--dur-cross) var(--ease-out)",
        }}
      >
        {/* هالة خفيفة ورا الأيقونة */}
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-[16px]"
          style={{
            background: light
              ? "radial-gradient(circle at 50% 45%, rgba(255,255,255,.9), transparent 65%)"
              : "radial-gradient(circle at 50% 45%, rgba(255,255,255,.35), transparent 65%)",
            transition: "background var(--dur-cross) var(--ease-out)",
          }}
        />
        {light ? (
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
          [light ? "left" : "right"]: "60px",
          color: "var(--glass-ink)",
          transition: "opacity var(--dur-cross) var(--ease-out)",
        }}
      >
        {light ? "Light" : "Dark"}
      </span>
      {!ready && <span className="sr-only">…</span>}
    </button>
  );
}
