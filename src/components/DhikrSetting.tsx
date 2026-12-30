import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

/** مفتاح تشغيل/إيقاف تذكير الذكر في «حسابي» — للطالب المسلم بس. */
export function DhikrSetting() {
  const { user, profile } = useAuth();
  const [on, setOn] = useState(true);
  const pref = (profile as { dhikr_enabled?: boolean | null } | null)?.dhikr_enabled;

  useEffect(() => {
    if (pref !== undefined && pref !== null) setOn(pref !== false);
  }, [pref]);

  async function toggle() {
    if (!user) return;
    const next = !on;
    setOn(next);
    await supabase.from("profiles").update({ dhikr_enabled: next } as never).eq("id", user.id);
  }

  return (
    <button type="button" onClick={() => void toggle()} className="mt-5 w-full rounded-2xl bg-card p-4 text-start shadow-card">
      <span className="flex items-center justify-between">
        <span className="text-sm font-extrabold">🕌 تذكير بالذكر</span>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${on ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}>
          {on ? "مفعّل" : "مقفول"}
        </span>
      </span>
    </button>
  );
}
