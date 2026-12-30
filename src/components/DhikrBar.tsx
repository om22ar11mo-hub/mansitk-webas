import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { BAQARAH_END, IKHLAS, dhikrForHour, duaForDay, isNight } from "@/lib/dhikr";
import { PrayerCard } from "@/components/PrayerCard";

/**
 * شريط ذكر هادي للطالب المسلم بس (الديانة = مسلم في ملفه).
 * بيتغيّر كل ساعة، وفيه ذكر الليل (خواتيم البقرة والإخلاص)، وجوامع الدعاء.
 * الطالب يقدر يقفله من نفس الشريط أو من «حسابي».
 */
export function DhikrBar() {
  const { user, profile } = useAuth();
  const [open, setOpen] = useState<"none" | "night" | "dua">("none");
  const [hidden, setHidden] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [tick, setTick] = useState(0);

  const religion = (profile as { religion?: string | null } | null)?.religion ?? "";
  const pref = (profile as { dhikr_enabled?: boolean | null } | null)?.dhikr_enabled;

  useEffect(() => {
    if (pref === undefined) return;
    setEnabled(pref !== false);
  }, [pref]);

  // تحديث الذكر مع تغيّر الساعة
  useEffect(() => {
    const t = window.setInterval(() => setTick((v) => v + 1), 60_000);
    return () => window.clearInterval(t);
  }, []);

  if (religion !== "مسلم" || enabled === false || hidden) return null;

  const now = new Date();
  void tick;
  const dhikr = dhikrForHour(now);
  const dua = duaForDay(now);
  const night = isNight(now);

  async function turnOff() {
    setHidden(true);
    if (!user) return;
    setEnabled(false);
    await supabase.from("profiles").update({ dhikr_enabled: false } as never).eq("id", user.id);
  }

  return (
    <div className="mt-4">
    <div className="overflow-hidden rounded-2xl border border-[#e3d8c3] bg-[#fbf7ee]">
      <div className="flex items-start gap-2 px-3 py-2.5">
        <span className="mt-0.5 text-[15px]">🕌</span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-bold leading-relaxed text-[#2a2018]">{dhikr.text}</p>
          <p className="mt-1 text-[10.5px] text-[#8b7a68]">
            {dhikr.repeat ? `${dhikr.repeat} مرات · ` : ""}
            {dhikr.source}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {night && (
              <button
                type="button"
                onClick={() => setOpen(open === "night" ? "none" : "night")}
                className="rounded-full bg-white px-2.5 py-1 text-[10.5px] font-bold text-[#1d5557] shadow-sm"
              >
                خواتيم البقرة والإخلاص
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(open === "dua" ? "none" : "dua")}
              className="rounded-full bg-white px-2.5 py-1 text-[10.5px] font-bold text-[#1d5557] shadow-sm"
            >
              دعاء اليوم
            </button>
            <Link
              to="/adhkar"
              className="rounded-full bg-white px-2.5 py-1 text-[10.5px] font-bold text-[#1d5557] shadow-sm"
            >
              {now.getHours() < 15 ? "أذكار الصباح" : "أذكار المساء"}
            </Link>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void turnOff()}
          aria-label="إيقاف التذكير"
          className="mt-0.5 rounded-full p-1 text-[#8b7a68]"
        >
          <X className="size-3.5" />
        </button>
      </div>

      {open === "dua" && (
        <div className="border-t border-[#e3d8c3] px-3 py-2.5">
          <p className="text-[13px] leading-relaxed text-[#2a2018]">{dua.text}</p>
          <p className="mt-1 text-[10.5px] text-[#8b7a68]">{dua.source}</p>
        </div>
      )}

      {open === "night" && (
        <div className="space-y-2 border-t border-[#e3d8c3] px-3 py-2.5">
          <p className="text-[11px] font-bold text-[#1d5557]">سورة الإخلاص — ٣ مرات</p>
          {IKHLAS.map((a) => (
            <p key={a.id} className="text-[13.5px] leading-loose text-[#2a2018]">
              {a.text}
            </p>
          ))}
          <p className="pt-1 text-[11px] font-bold text-[#1d5557]">خواتيم سورة البقرة</p>
          {BAQARAH_END.map((a) => (
            <p key={a.id} className="text-[13.5px] leading-loose text-[#2a2018]">
              {a.text}
            </p>
          ))}
          <p className="text-[10.5px] text-[#8b7a68]">الرسم العثماني — api.alquran.cloud</p>
        </div>
      )}
    </div>
    <PrayerCard />
    </div>
  );
}
