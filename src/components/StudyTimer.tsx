// عدّاد مذاكرة بالمواد: تختار المواد والدقايق المستهدفة، بتشغّل العدّاد مادة مادة،
// وبيتحفظ محليًا على الجهاز — ولو مسجل دخول بيترفع لحسابه كمان.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Timer, Settings2, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

// جدول study_sessions لسه مش في أنواع Supabase المولّدة — بنكلّم نفسه بشكل غير مقيّد
const db = supabase as unknown as { from: (table: string) => any };

const SUBJECTS = [
  "كيمياء",
  "فيزياء",
  "أحياء",
  "رياضيات",
  "عربي",
  "إنجليزي",
  "تاريخ",
  "جغرافيا",
  "فلسفة",
  "علم نفس",
  "دين",
];

const GOALS_KEY = "mansitk-study-goals-v1";
const LOG_KEY = "mansitk-study-log-v1";

type Goal = { subject: string; minutes: number };
type Log = Record<string, Record<string, number>>; // يوم → مادة → دقايق

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* التخزين مش متاح */
  }
}

function beep(times = 2) {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctx();
    let t = ctx.currentTime;
    for (let i = 0; i < times; i += 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
      t += 0.6;
    }
    setTimeout(() => void ctx.close().catch(() => undefined), times * 700 + 400);
  } catch {
    /* الصوت مش متاح */
  }
}

export function StudyTimer({ only }: { only?: string[] } = {}) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [log, setLog] = useState<Log>({});
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Goal[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [sec, setSec] = useState(0);
  const [userId, setUserId] = useState<string | null>(null);
  const tickRef = useRef(0);

  const today = todayKey();
  const todayLog = log[today] ?? {};

  useEffect(() => {
    const savedGoals = readJson<Goal[]>(GOALS_KEY, []);
    const savedLog = readJson<Log>(LOG_KEY, {});
    setGoals(savedGoals);
    setDraft(savedGoals.length ? savedGoals : SUBJECTS.slice(0, 3).map((s) => ({ subject: s, minutes: 45 })));
    setLog(savedLog);
    setEditing(savedGoals.length === 0);
    supabase.auth.getSession().then(({ data }) => {
      const uid = data.session?.user?.id ?? null;
      setUserId(uid);
      if (!uid) return;
      const since = new Date(Date.now() - 6 * 86400000);
      const from = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, "0")}-${String(since.getDate()).padStart(2, "0")}`;
      db.from("study_sessions")
        .select("day, subject, minutes")
        .gte("day", from)
        .then(({ data: rows }: { data: { day: string; subject: string; minutes: number }[] | null }) => {
          if (!rows?.length) return;
          setLog((prev) => {
            const next: Log = { ...prev };
            for (const r of rows as { day: string; subject: string; minutes: number }[]) {
              const day = String(r.day).slice(0, 10);
              next[day] = { ...(next[day] ?? {}) };
              next[day][r.subject] = Math.max(next[day][r.subject] ?? 0, r.minutes);
            }
            writeJson(LOG_KEY, next);
            return next;
          });
        });
    });
  }, []);

  const pushRemote = useCallback(
    async (subject: string, minutes: number) => {
      if (!userId) return;
      await db
        .from("study_sessions")
        .upsert(
          { user_id: userId, day: today, subject, minutes, updated_at: new Date().toISOString() },
          { onConflict: "user_id,day,subject" },
        )
        .then(({ error }: { error: { message: string } | null }) => {
          if (error) console.warn("study_sessions upsert", error.message);
        });
    },
    [userId, today],
  );

  const addMinute = useCallback(
    (subject: string) => {
      setLog((prev) => {
        const day = { ...(prev[today] ?? {}) };
        day[subject] = (day[subject] ?? 0) + 1;
        const next = { ...prev, [today]: day };
        writeJson(LOG_KEY, next);
        void pushRemote(subject, day[subject]);
        return next;
      });
    },
    [today, pushRemote],
  );

  useEffect(() => {
    if (!running || !active) return;
    const id = setInterval(() => {
      setSec((s) => {
        const next = s + 1;
        tickRef.current = next;
        if (next % 60 === 0) addMinute(active);
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, active, addMinute]);

  const goalFor = (subject: string) => goals.find((g) => g.subject === subject)?.minutes ?? 0;

  useEffect(() => {
    if (!active || !running) return;
    const done = (todayLog[active] ?? 0) + Math.floor(sec / 60);
    const goal = goalFor(active);
    if (goal > 0 && done >= goal) {
      setRunning(false);
      beep(2);
      toast.success(`خلصت هدف ${active} النهاردة 🎉`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sec]);

  const minutesOf = (subject: string) => (todayLog[subject] ?? 0) + (active === subject ? Math.floor(sec / 60) : 0);
  const totalDone = goals.reduce((a, g) => a + Math.min(minutesOf(g.subject), g.minutes), 0);
  const totalGoal = goals.reduce((a, g) => a + g.minutes, 0);
  const totalPct = totalGoal > 0 ? Math.round((totalDone / totalGoal) * 100) : 0;

  const weakest = useMemo(() => {
    const list = goals
      .map((g) => ({ ...g, done: minutesOf(g.subject) }))
      .filter((g) => g.done < g.minutes)
      .sort((a, b) => b.minutes - b.done - (a.minutes - a.done));
    return list[0] ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goals, todayLog, active, sec]);

  const week = useMemo(() => {
    const out: { day: string; label: string; minutes: number }[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const minutes = Object.values(log[key] ?? {}).reduce((a, b) => a + b, 0);
      out.push({ day: key, label: ["أحد", "اثن", "ثلا", "أرب", "خمي", "جمع", "سبت"][d.getDay()], minutes });
    }
    return out;
  }, [log]);
  const weekMax = Math.max(60, ...week.map((w) => w.minutes));

  function saveGoals() {
    const clean = draft
      .filter((g) => g.minutes > 0)
      .map((g) => ({ subject: g.subject, minutes: Math.max(5, Math.round(g.minutes)) }));
    if (!clean.length) {
      toast.error("اختار مادة واحدة على الأقل");
      return;
    }
    setGoals(clean);
    writeJson(GOALS_KEY, clean);
    setEditing(false);
    if (!clean.some((g) => g.subject === active)) {
      setActive(clean[0].subject);
      setRunning(false);
      setSec(0);
    }
    toast.success("اتحفظت موادك");
  }

  function toggleDraft(subject: string) {
    setDraft((prev) =>
      prev.some((g) => g.subject === subject)
        ? prev.filter((g) => g.subject !== subject)
        : [...prev, { subject, minutes: 45 }],
    );
  }

  function pick(subject: string) {
    if (active === subject) {
      setRunning((r) => !r);
      return;
    }
    setActive(subject);
    setSec(0);
    setRunning(true);
  }

  const activeDone = active ? minutesOf(active) : 0;
  const activeGoal = active ? goalFor(active) : 0;
  const activePct = activeGoal > 0 ? Math.min(1, activeDone / activeGoal) : 0;
  const R = 46;
  const C = 2 * Math.PI * R;

  return (
    <div className="mb-4 rounded-2xl bg-card p-4 shadow-card">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Timer className="size-4 text-primary" />
          <p className="font-extrabold">عدّاد المذاكرة</p>
        </div>
        <Button size="sm" variant="ghost" className="min-h-8 text-xs" onClick={() => setEditing((v) => !v)}>
          <Settings2 className="size-3.5" /> {editing ? "إلغاء" : "المواد والأهداف"}
        </Button>
      </div>

      {editing ? (
        <div className="space-y-2">
          <p className="text-xs font-bold text-muted-foreground">اختار المواد والدقايق اللي عايز تخلصها النهاردة:</p>
          <div className="space-y-1.5">
            {(only && only.length ? SUBJECTS.filter((s) => only.includes(s)) : SUBJECTS).map((s) => {
              const row = draft.find((g) => g.subject === s);
              return (
                <div key={s} className="flex items-center gap-2 rounded-xl bg-muted/30 px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => toggleDraft(s)}
                    className={`flex min-h-9 flex-1 items-center gap-2 text-sm font-bold ${row ? "text-foreground" : "text-muted-foreground"}`}
                  >
                    <span
                      className={`flex size-5 items-center justify-center rounded-md border ${row ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40"}`}
                    >
                      {row ? <Check className="size-3.5" /> : null}
                    </span>
                    {s}
                  </button>
                  {row ? (
                    <input
                      type="number"
                      min={5}
                      max={300}
                      value={row.minutes}
                      onChange={(e) =>
                        setDraft((prev) =>
                          prev.map((g) => (g.subject === s ? { ...g, minutes: Number(e.target.value) || 0 } : g)),
                        )
                      }
                      className="w-16 rounded-lg bg-background px-2 py-1 text-center text-sm font-bold outline-none"
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
          <Button size="sm" className="min-h-9 w-full" onClick={saveGoals}>
            ابدأ بالأهداف دي
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between text-xs font-bold text-muted-foreground">
            <span>هدف النهاردة</span>
            <span>
              {totalDone} / {totalGoal} دقيقة · {totalPct}%
            </span>
          </div>
          <div className="mb-3 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-success transition-[width] duration-300" style={{ width: `${totalPct}%` }} />
          </div>

          {weakest ? (
            <p className="mb-3 rounded-xl bg-primary/10 p-2 text-center text-xs font-bold text-primary">
              فاضل {weakest.minutes - weakest.done} دقيقة في {weakest.subject} · خلصت{" "}
              {Math.round((weakest.done / weakest.minutes) * 100)}% منها
            </p>
          ) : (
            <p className="mb-3 rounded-xl bg-success/15 p-2 text-center text-xs font-bold text-success">
              خلصت أهداف النهاردة كلها 🎉
            </p>
          )}

          <div className="mb-3 flex flex-wrap gap-1.5">
            {goals.map((g) => {
              const done = Math.min(minutesOf(g.subject), g.minutes);
              const pct = Math.round((done / g.minutes) * 100);
              return (
                <button
                  key={g.subject}
                  type="button"
                  onClick={() => pick(g.subject)}
                  className={`min-h-9 rounded-xl px-3 py-1.5 text-xs font-bold ${
                    active === g.subject ? "bg-primary text-primary-foreground" : "bg-muted/40 text-foreground"
                  }`}
                >
                  {g.subject} · {done}/{g.minutes}
                  <span className="ms-1 opacity-70">({pct}%)</span>
                </button>
              );
            })}
          </div>

          {active ? (
            <div className="flex items-center gap-4 rounded-2xl bg-muted/20 p-3">
              <div className="relative">
                <svg width="108" height="108" viewBox="0 0 108 108" className="-rotate-90">
                  <circle cx="54" cy="54" r={R} fill="none" strokeWidth="9" className="stroke-muted" />
                  <circle
                    cx="54"
                    cy="54"
                    r={R}
                    fill="none"
                    strokeWidth="9"
                    strokeLinecap="round"
                    className="stroke-primary transition-[stroke-dashoffset] duration-300"
                    strokeDasharray={C}
                    strokeDashoffset={C * (1 - activePct)}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-extrabold">
                    {String(Math.floor(sec / 60)).padStart(2, "0")}:{String(sec % 60).padStart(2, "0")}
                  </span>
                  <span className="text-[10px] font-bold text-muted-foreground">{active}</span>
                </div>
              </div>
              <div className="flex-1">
                <p className="text-sm font-extrabold">{active}</p>
                <p className="text-xs text-muted-foreground">
                  {activeDone} من {activeGoal} دقيقة · {Math.round(activePct * 100)}%
                </p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" className="min-h-9" onClick={() => setRunning((r) => !r)}>
                    {running ? <Pause className="size-4" /> : <Play className="size-4" />}
                    {running ? "وقّف" : "كمّل"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-9"
                    onClick={() => {
                      setRunning(false);
                      setSec(0);
                    }}
                  >
                    <RotateCcw className="size-4" /> تصفير
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <p className="rounded-xl bg-muted/30 p-3 text-center text-xs font-bold text-muted-foreground">
              اختار مادة من فوق عشان تبدأ العدّاد
            </p>
          )}

          <div className="mt-3">
            <p className="mb-1 text-[11px] font-bold text-muted-foreground">آخر ٧ أيام (دقايق)</p>
            <div className="flex items-end gap-1.5">
              {week.map((w) => (
                <div key={w.day} className="flex flex-1 flex-col items-center gap-1">
                  <div className="flex h-12 w-full items-end">
                    <div
                      className={`w-full rounded-t-md ${w.day === today ? "bg-primary" : "bg-primary/40"}`}
                      style={{ height: `${Math.max(3, (w.minutes / weekMax) * 100)}%` }}
                      title={`${w.minutes} دقيقة`}
                    />
                  </div>
                  <span className="text-[9px] font-bold text-muted-foreground">{w.label}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
