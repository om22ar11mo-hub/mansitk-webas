// قسم تعلّم لغة الإشارة: درس لكل حرف وكلمة، تدريب بالكاميرا، تكرار متباعد، وسلسلة أيام.
// كل حاجة على الجهاز — مفيش أي صورة بتطلع من الموبايل.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Camera, CameraOff, Check, Flame, RotateCcw, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { classify, type FingerprintSet } from "@/lib/sign-knn";
import { startHandTracker, type Tracker } from "@/lib/hand-tracker";

export const Route = createFileRoute("/_authenticated/learn-sign")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "تعلّم لغة الإشارة | منصتك" },
      { description: "دروس الحروف والكلمات، تدريب بالكاميرا، وتكرار متباعد — كل حاجة على جهازك." },
    ],
  }),
  component: LearnSignPage,
});

type Lesson = {
  code: string;
  kind: "letter" | "word";
  text: string;
  file: string | null;
  steps: string[];
  memory: string;
  mistake: string;
};
type LessonFile = { source: string; letters: Lesson[]; words: Lesson[] };
type Item = { ok: number; bad: number; last: number; due: number };
type Progress = { items: Record<string, Item>; days: Record<string, number> };

const KEY = "mansitk-learn-sign-v1";
const DAY_MS = 86400000;
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Progress;
  } catch {
    /* التخزين مش متاح */
  }
  return { items: {}, days: {} };
}

function saveProgress(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* التخزين مش متاح */
  }
}

function LearnSignPage() {
  const [lessons, setLessons] = useState<LessonFile | null>(null);
  const [fp, setFp] = useState<FingerprintSet | null>(null);
  const fpRef = useRef<FingerprintSet | null>(null);
  const [tab, setTab] = useState<"lessons" | "practice" | "progress">("lessons");
  const [open, setOpen] = useState<Lesson | null>(null);
  const [progress, setProgress] = useState<Progress>({ items: {}, days: {} });
  const [target, setTarget] = useState<Lesson | null>(null);
  const [read, setRead] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<"ok" | "bad" | null>(null);
  const [camOn, setCamOn] = useState(false);
  const [busy, setBusy] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef<Tracker | null>(null);
  const holdRef = useRef<{ label: string; since: number }>({ label: "", since: 0 });
  const lockRef = useRef(0);
  const answeredRef = useRef<string | null>(null);

  useEffect(() => {
    setProgress(loadProgress());
    fetch("/sign-lessons.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: LessonFile | null) => d && setLessons(d))
      .catch(() => undefined);
    fetch("/sign-landmarks.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: FingerprintSet | null) => {
        if (!d?.letters?.length) return;
        fpRef.current = d;
        setFp(d);
      })
      .catch(() => undefined);
  }, []);

  const all = useMemo(() => [...(lessons?.letters ?? []), ...(lessons?.words ?? [])], [lessons]);

  const grade = useCallback((code: string, correct: boolean) => {
    setProgress((prev) => {
      const item = prev.items[code] ?? { ok: 0, bad: 0, last: 0, due: 0 };
      const ok = item.ok + (correct ? 1 : 0);
      const bad = item.bad + (correct ? 0 : 1);
      // تكرار متباعد: صح = المسافة بتطول، غلط = بترجع بسرعة
      const gap = correct ? Math.min(7 * DAY_MS, DAY_MS * Math.pow(2, Math.min(3, ok - 1))) : 10 * 60 * 1000;
      const next: Progress = {
        items: { ...prev.items, [code]: { ok, bad, last: Date.now(), due: Date.now() + gap } },
        days: { ...prev.days, [todayKey()]: (prev.days[todayKey()] ?? 0) + 1 },
      };
      saveProgress(next);
      return next;
    });
  }, []);

  // اختيار اللي جاي: المستحق للمراجعة أولًا، بعدين الجديد، بعدين الأقل صحة
  const pickNext = useCallback(() => {
    const pool = lessons?.letters ?? [];
    if (!pool.length) return;
    const now = Date.now();
    const scored = pool.map((l) => {
      const it = progress.items[l.code];
      const dueIn = it ? it.due - now : -1;
      const weight = it ? (it.bad > it.ok ? -2 : it.ok) : -1;
      return { l, dueIn, weight };
    });
    const due = scored.filter((s) => s.dueIn <= 0).sort((a, b) => a.weight - b.weight || a.dueIn - b.dueIn);
    const next = (due[0] ?? scored.sort((a, b) => a.weight - b.weight)[0])?.l ?? null;
    setTarget(next);
    setVerdict(null);
    setRead(null);
    answeredRef.current = null;
  }, [lessons, progress]);

  useEffect(() => {
    if (tab === "practice" && !target) pickNext();
  }, [tab, target, pickNext]);

  const stopCam = useCallback(() => {
    trackerRef.current?.stop();
    trackerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamOn(false);
    setRead(null);
    holdRef.current = { label: "", since: 0 };
  }, []);

  useEffect(() => () => stopCam(), [stopCam]);

  const onFrame = useCallback(
    (frame: { pts: number[][]; W: number; H: number }) => {
      const set = fpRef.current;
      if (!set) return;
      const match = classify(frame.pts, set, { W: frame.W, H: frame.H, maxDistance: 4.5 });
      const label = match?.label ?? null;
      if (label !== read) setRead(label);
      if (!match || !label) {
        holdRef.current = { label: "", since: 0 };
        return;
      }
      if (holdRef.current.label !== label) {
        holdRef.current = { label, since: performance.now() };
        return;
      }
      if (performance.now() - holdRef.current.since < 800) return;
      if (performance.now() < lockRef.current) return;
      // اتأكدنا من الشكل — بنحكم مرة واحدة لكل هدف
      if (!target || answeredRef.current === target.code) return;
      answeredRef.current = target.code;
      const wanted = target.text;
      const ok = label === wanted || (label === "ظ / ط" && (wanted === "ظ" || wanted === "ط"));
      lockRef.current = performance.now() + 1800;
      setVerdict(ok ? "ok" : "bad");
      grade(target.code, ok);
      holdRef.current = { label: "", since: 0 };
      if (ok) toast.success("صح! 👏");
      else toast.error(`دي شكل «${label}» — المطلوب «${wanted}»`);
    },
    [grade, read, target],
  );

  async function startCam() {
    if (camOn) {
      stopCam();
      return;
    }
    if (!fp) {
      toast.error("بصمات الحروف لسه بتتحمل — استنى لحظة");
      return;
    }
    setBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        await v.play().catch(() => undefined);
      }
      if (v) {
        trackerRef.current = await startHandTracker(v, onFrame);
        setCamOn(true);
      }
    } catch {
      toast.error("مش قادر أفتح الكاميرا — اسمح للموقع بالكاميرا");
    } finally {
      setBusy(false);
    }
  }

  const known = Object.values(progress.items).filter((i) => i.ok >= 3).length;
  const needReview = Object.entries(progress.items).filter(([, i]) => i.bad > 0 && i.due <= Date.now()).length;
  const todayCount = progress.days[todayKey()] ?? 0;
  const DAILY = 10;

  const streak = useMemo(() => {
    let n = 0;
    for (let i = 0; i < 400; i += 1) {
      const d = new Date(Date.now() - i * DAY_MS);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if ((progress.days[key] ?? 0) > 0) n += 1;
      else if (i > 0) break;
    }
    return n;
  }, [progress.days]);

  const lessonImg = (l: Lesson) =>
    l.kind === "letter" ? (l.file ? `/sign/${l.file}` : null) : l.file ? `/sign-words/${l.file}` : null;

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-2xl px-4 pb-10">
        <div className="mb-3 rounded-2xl bg-card p-4 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <p className="font-extrabold">🤟 تعلّم لغة الإشارة</p>
            <Link to="/sign" className="text-xs font-bold text-primary underline">
              المترجم
            </Link>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            ٢٨ حرف و١٥ كلمة — درس لكل واحد، وتدريب بالكاميرا على جهازك.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold">
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">عرفت {known} حرف</span>
            <span className="rounded-full bg-warning/15 px-2.5 py-1 text-warning">{needReview} محتاجين مراجعة</span>
            <span className="flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-1 text-success">
              <Flame className="size-3" /> {streak} يوم متتابع
            </span>
          </div>
        </div>

        <div className="mb-3 flex gap-2">
          {(
            [
              { id: "lessons", label: "الدروس" },
              { id: "practice", label: "تدريب" },
              { id: "progress", label: "تقدمي" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-10 flex-1 rounded-xl text-sm font-bold ${tab === t.id ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground"}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "lessons" && (
          <>
            <p className="mb-1 text-xs font-bold text-muted-foreground">الحروف</p>
            <div className="mb-3 grid grid-cols-4 gap-2 min-[420px]:grid-cols-6">
              {(lessons?.letters ?? []).map((l) => {
                const it = progress.items[l.code];
                return (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => setOpen(l)}
                    className={`relative flex flex-col items-center gap-0.5 rounded-xl p-1.5 ${it && it.ok >= 3 ? "bg-success/15" : "bg-card"}`}
                  >
                    {lessonImg(l) ? (
                      <img src={lessonImg(l)!} alt={`إشارة ${l.text}`} width={56} height={56} className="size-14 rounded-lg bg-white object-contain" />
                    ) : null}
                    <span className="text-sm font-extrabold">{l.text}</span>
                    {it?.bad ? <span className="absolute end-1 top-1 size-2 rounded-full bg-warning" /> : null}
                  </button>
                );
              })}
            </div>
            <p className="mb-1 text-xs font-bold text-muted-foreground">الكلمات</p>
            <div className="grid grid-cols-2 gap-2">
              {(lessons?.words ?? []).map((w) => (
                <button key={w.code} type="button" onClick={() => setOpen(w)} className="flex items-center gap-2 rounded-xl bg-card p-2 text-start">
                  {lessonImg(w) ? (
                    <img src={lessonImg(w)!} alt={`إشارة ${w.text}`} width={56} height={56} className="size-14 rounded-lg bg-white object-contain" />
                  ) : null}
                  <span className="text-sm font-extrabold">{w.text}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {tab === "practice" && (
          <>
            <div className="mb-3 rounded-2xl bg-card p-4 text-center shadow-card">
              {target ? (
                <>
                  <p className="text-xs font-bold text-muted-foreground">اعمل الإشارة دي:</p>
                  <p className="text-4xl font-extrabold">{target.text}</p>
                  {verdict === "ok" ? (
                    <p className="mt-1 flex items-center justify-center gap-1 text-sm font-bold text-success">
                      <Check className="size-4" /> صح
                    </p>
                  ) : verdict === "bad" ? (
                    <p className="mt-1 flex items-center justify-center gap-1 text-sm font-bold text-destructive">
                      <X className="size-4" /> غلط — شوف الصح تحت
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {read ? `شايف: ${read}` : "شغّل الكاميرا وثبّت إيدك على الشكل"}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm font-bold text-muted-foreground">بجهّز التدريب…</p>
              )}
            </div>

            <div className="relative mb-3 overflow-hidden rounded-2xl bg-black">
              <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full scale-x-[-1] object-cover" />
              {!camOn && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs text-white/80">
                  <Camera className="size-7" />
                  <p>الكاميرا مقفولة</p>
                </div>
              )}
            </div>

            <div className="mb-3 flex gap-2">
              <Button className="min-h-11 flex-1" variant={camOn ? "destructive" : "default"} onClick={() => void startCam()} disabled={busy}>
                {camOn ? <CameraOff className="size-4" /> : <Camera className="size-4" />}
                {camOn ? "اقفل الكاميرا" : "شغّل الكاميرا"}
              </Button>
              <Button variant="secondary" className="min-h-11" onClick={pickNext}>
                <RotateCcw className="size-4" /> حرف تاني
              </Button>
            </div>

            {verdict === "bad" && target && lessonImg(target) ? (
              <div className="flex flex-col items-center rounded-2xl bg-card p-3 shadow-card">
                <p className="mb-1 text-xs font-bold text-muted-foreground">الشكل الصح لـ«{target.text}»:</p>
                <img src={lessonImg(target)!} alt={`إشارة ${target.text}`} width={120} height={120} className="size-28 rounded-xl bg-white object-contain" />
                <p className="mt-1 text-center text-[11px] text-muted-foreground">{target.memory}</p>
              </div>
            ) : null}
          </>
        )}

        {tab === "progress" && (
          <>
            <div className="mb-3 rounded-2xl bg-card p-4 shadow-card">
              <p className="mb-2 text-sm font-extrabold">هدف النهاردة</p>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-success" style={{ width: `${Math.min(100, (todayCount / DAILY) * 100)}%` }} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {todayCount} من {DAILY} محاولات · سلسلة {streak} يوم
              </p>
            </div>
            <div className="mb-3 rounded-2xl bg-card p-4 shadow-card">
              <p className="mb-2 flex items-center gap-1 text-sm font-extrabold">
                <Sparkles className="size-4 text-primary" /> محتاجين مراجعة
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(lessons?.letters ?? [])
                  .filter((l) => (progress.items[l.code]?.bad ?? 0) > 0 && (progress.items[l.code]?.ok ?? 0) < 3)
                  .map((l) => (
                    <span key={l.code} className="rounded-full bg-warning/15 px-2.5 py-1 text-sm font-bold text-warning">
                      {l.text}
                    </span>
                  ))}
                {(lessons?.letters ?? []).every((l) => (progress.items[l.code]?.bad ?? 0) === 0) ? (
                  <span className="text-xs text-muted-foreground">مفيش حروف محتاجة مراجعة لحد دلوقتي</span>
                ) : null}
              </div>
            </div>
            <div className="rounded-2xl bg-card p-4 shadow-card">
              <p className="mb-2 text-sm font-extrabold">اللي عرفته</p>
              <div className="flex flex-wrap gap-1.5">
                {(lessons?.letters ?? [])
                  .filter((l) => (progress.items[l.code]?.ok ?? 0) >= 3)
                  .map((l) => (
                    <span key={l.code} className="rounded-full bg-success/15 px-2.5 py-1 text-sm font-bold text-success">
                      {l.text}
                    </span>
                  ))}
                {known === 0 ? <span className="text-xs text-muted-foreground">لسه — ابدأ من تبويب «تدريب»</span> : null}
              </div>
            </div>
          </>
        )}

        {open ? (
          <div className="fixed inset-0 z-50 flex items-end bg-black/60 p-0" onClick={() => setOpen(null)}>
            <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-3xl bg-background p-4" onClick={(e) => e.stopPropagation()}>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-lg font-extrabold">إشارة «{open.text}»</p>
                <button type="button" onClick={() => setOpen(null)} className="rounded-full bg-muted p-1.5">
                  <X className="size-4" />
                </button>
              </div>
              {lessonImg(open) ? (
                <img src={lessonImg(open)!} alt={`إشارة ${open.text}`} width={160} height={160} className="mx-auto size-40 rounded-2xl bg-white object-contain" />
              ) : null}
              <p className="mt-3 text-xs font-bold text-muted-foreground">إزاي تعملها:</p>
              <ol className="mt-1 list-decimal space-y-1 ps-5 text-sm">
                {open.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <p className="mt-3 rounded-xl bg-primary/10 p-2 text-sm">
                <b>أسهل طريقة للحفظ:</b> {open.memory}
              </p>
              <p className="mt-2 rounded-xl bg-warning/15 p-2 text-sm">
                <b>أكتر غلطة:</b> {open.mistake}
              </p>
              <div className="mt-3 flex gap-2">
                <Button className="min-h-10 flex-1" onClick={() => grade(open.code, true)}>
                  <Check className="size-4" /> عرفتها
                </Button>
                <Button
                  variant="outline"
                  className="min-h-10 flex-1"
                  onClick={() => {
                    grade(open.code, false);
                    toast("تمام — هترجعلك قريب للمراجعة");
                  }}
                >
                  <RotateCcw className="size-4" /> راجعها بعدين
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
          الدروس مبنية على بصمات الإيد الحقيقية لمجموعة ARSL (CC BY-SA 4.0) وصور الكلمات (CC0). دي أبجدية المنصة المتعارف عليها — مش بديل رسمي عن لغة الإشارة المصرية، ومحتاجة مراجعة من مختص.
        </p>
      </div>
    </AppShell>
  );
}
