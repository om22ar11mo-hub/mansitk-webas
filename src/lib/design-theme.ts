import { useEffect, useState } from "react";

/** ثيمات الشكل: classic = الشكل الحالي، g4 = التصميم الجديد (كريمي/تيل/طوبي) */
export type DesignId = "classic" | "g4";

const KEY = "mansitk-design";
const EVENT = "mansitk-design-change";

function read(): DesignId {
  if (typeof window === "undefined") return "classic";
  try {
    return localStorage.getItem(KEY) === "g4" ? "g4" : "classic";
  } catch {
    return "classic";
  }
}

function apply(design: DesignId) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.design = design;
  document.documentElement.classList.toggle("design-g4", design === "g4");
}

export function setDesignTheme(design: DesignId) {
  try {
    localStorage.setItem(KEY, design);
  } catch {
    /* التخزين مقفول — بنكمل بالحالة الحالية */
  }
  apply(design);
  window.dispatchEvent(new Event(EVENT));
}

/** الافتراضي هو الشكل الحالي لحد ما المستخدم يختار غير كده */
export function useDesignTheme() {
  const [design, setLocal] = useState<DesignId>("classic");

  useEffect(() => {
    const sync = () => setLocal(read());
    sync();
    apply(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return {
    design,
    setDesign: (d: DesignId) => {
      setLocal(d);
      setDesignTheme(d);
    },
  };
}
