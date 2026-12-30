import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { PRAYER_LABEL, fetchTimings, nextPrayer, type Timings } from "@/lib/prayer-times";

/**
 * مواقيت الصلاة + تنبيه قبل الصلاة بربع ساعة — للطالب المسلم اللي فعّل التذكير بس.
 * المواقيت من Aladhan API (طريقة الهيئة المصرية العامة للمساحة) حسب محافظته.
 */
export function PrayerCard() {
  const { user, profile } = useAuth();
  const [timings, setTimings] = useState<Timings | null>(null);
  const [failed, setFailed] = useState(false);
  const [soon, setSoon] = useState<string | null>(null);
  const [on, setOn] = useState<boolean | null>(null);

  const gov = (profile as { governorate?: string | null } | null)?.governorate ?? "";
  const pref = (profile as { prayer_reminder?: boolean | null } | null)?.prayer_reminder === true;
  useEffect(() => {
    if (pref !== undefined) setOn(pref);
  }, [pref]);
  const enabled = on === null ? pref : on;

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void fetchTimings(gov)
      .then((t) => {
        if (!alive) return;
        if (t) setTimings(t);
        else setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [enabled, gov]);

  // تنبيه قبل الصلاة بربع ساعة (شريط جوّه المنصة، مش إشعار خارجي)
  useEffect(() => {
    if (!timings) return;
    const check = () => {
      const n = nextPrayer(timings);
      setSoon(n.inMinutes <= 15 && n.inMinutes > 0 ? n.label : null);
    };
    check();
    const t = window.setInterval(check, 60_000);
    return () => window.clearInterval(t);
  }, [timings]);

  if (!user) return null;

  if (!enabled) {
    return (
      <button
        type="button"
        onClick={() => {
          setOn(true);
          void supabase.from("profiles").update({ prayer_reminder: true } as never).eq("id", user.id);
        }}
        className="mt-2 w-full rounded-2xl bg-[#fbf7ee] px-3 py-2 text-start text-[11.5px] font-bold text-[#1d5557] shadow-sm"
      >
        🕋 فعّل تذكير الصلاة
      </button>
    );
  }

  if (failed) {
    return <p className="mt-2 text-center text-[11px] text-[#8b7a68]">تعذّر جلب المواقيت دلوقتي — جرّب تاني بعد شوية.</p>;
  }

  if (!timings) return <p className="mt-2 text-center text-[11px] text-[#8b7a68]">بنجيب مواقيت الصلاة…</p>;

  const next = nextPrayer(timings);

  return (
    <div className="mt-2 rounded-2xl border border-[#e3d8c3] bg-[#fbf7ee] px-3 py-2.5">
      {soon && (
        <p className="mb-1.5 rounded-xl bg-[#1d5557] px-2.5 py-1.5 text-center text-[11.5px] font-bold text-white">
          فاضل {next.inMinutes} دقيقة على صلاة {soon}
        </p>
      )}
      <div className="flex items-center justify-between">
        <p className="text-[12px] font-extrabold text-[#2a2018]">
          الصلاة الجاية: {next.label} · {next.at}
        </p>
        <button
          type="button"
          onClick={() => {
            setOn(false);
            void supabase.from("profiles").update({ prayer_reminder: false } as never).eq("id", user.id);
          }}
          className="text-[10.5px] font-bold text-[#8b7a68]"
        >
          إيقاف
        </button>
      </div>
      <div className="mt-1.5 grid grid-cols-5 gap-1 text-center">
        {(Object.keys(PRAYER_LABEL) as (keyof typeof PRAYER_LABEL)[]).map((k) => (
          <div key={k} className="rounded-lg bg-white px-1 py-1">
            <p className="text-[10px] font-bold text-[#8b7a68]">{PRAYER_LABEL[k]}</p>
            <p className="text-[11px] font-extrabold text-[#2a2018]">{timings[k]}</p>
          </div>
        ))}
      </div>
      <p className="mt-1 text-center text-[9.5px] text-[#8b7a68]">Aladhan · طريقة الهيئة المصرية العامة للمساحة</p>
    </div>
  );
}
