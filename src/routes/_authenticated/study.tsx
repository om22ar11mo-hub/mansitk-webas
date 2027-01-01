import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, Sparkles, CalendarDays, TrendingUp, TrendingDown, Minus, Trophy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, SectionTitle } from "@/components/AppShell";
import { Link } from "@tanstack/react-router";
import { StudyTimer } from "@/components/StudyTimer";
import { StudyToolsStrip } from "@/components/StudyToolsStrip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/study")({
  head: () => ({
    meta: [
      { title: "مساعد الدراسة | منصتك" },
      { name: "description", content: "درجاتك بتحكي: خطة أسبوعية على أضعف موادك، وتتبّع تقدمك مادة بمادة." },
      { property: "og:title", content: "مساعد الدراسة | منصتك" },
      { property: "og:description", content: "درجاتك → جدول أسبوعي + تركيز على أضعف مادة + تتبّع تقدمك." },
    ],
  }),
  component: StudyPage,
});

type Row = { subject: string; score: string; max: string };
type PlanItem = { subject: string; minutes: number; task: string };
type Plan = { focus: string; headline: string; days: { day: string; items: PlanItem[] }[]; tips: string[] };
type GradeRow = { subject: string; score: number; max: number; pct: number; recorded_at: string };
type SubjectStat = {
  subject: string;
  curr: GradeRow;
  prev?: GradeRow;
  delta: number | null;
  rank: number;
};

const EMPTY: Row[] = [{ subject: "", score: "", max: "50" }];

function pctColor(pct: number) {
  if (pct >= 75) return "text-success";
  if (pct >= 50) return "text-warning";
  return "text-destructive";
}

/** شريط مقارنة: الجزء اللي بين القديم والجديد بس، مع علامة عند الدرجة القديمة. */
function DeltaBar({ prev, now }: { prev: number | null; now: number }) {
  const old = prev ?? now;
  const diff = now - old;
  const low = Math.min(old, now);
  return (
    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-background">
      <div className="absolute inset-y-0 start-0 rounded-full bg-primary/50" style={{ width: `${low}%` }} />
      {diff !== 0 && (
        <div
          className={`absolute inset-y-0 ${diff < 0 ? "bg-destructive/60" : "bg-success"}`}
          style={{ insetInlineStart: `${low}%`, width: `${Math.abs(diff)}%` }}
        />
      )}
      {prev !== null && (
        <div className="absolute -inset-y-0.5 w-0.5 bg-foreground/70" style={{ insetInlineStart: `${prev}%` }} />
      )}
    </div>
  );
}

function deltaLabel(delta: number | null) {
  if (delta === null) return { text: "أول نتيجة", cls: "bg-primary/15 text-primary" };
  if (delta === 0) return { text: "ثابت", cls: "bg-muted text-muted-foreground" };
  if (delta > 0) return { text: `▲ اتحسنت ${delta} نقطة`, cls: "bg-success/15 text-success" };
  return { text: `▼ نزلت ${Math.abs(delta)} نقطة`, cls: "bg-destructive/15 text-destructive" };
}

function barColor(pct: number) {
  if (pct >= 75) return "bg-success";
  if (pct >= 50) return "bg-warning";
  return "bg-destructive";
}

function StudyPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [rows, setRows] = useState<Row[]>(EMPTY);
  const [hours, setHours] = useState("2");
  const [days, setDays] = useState("6");
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [source, setSource] = useState<string>("");
  const [resultRows, setResultRows] = useState<Record<string, string>>({});
  const [analysis, setAnalysis] = useState<{
    headline: string;
    improved: { subject: string; from: number; to: number; note: string }[];
    dropped: { subject: string; from: number; to: number; note: string }[];
    priority: string;
    steps: string[];
  } | null>(null);
  const [analysisBusy, setAnalysisBusy] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [openSubject, setOpenSubject] = useState<string | null>(null);
  const [subjectAnalysis, setSubjectAnalysis] = useState<
    Record<string, { headline: string; priority: string; steps: string[] }>
  >({});
  const [subjectBusy, setSubjectBusy] = useState<string | null>(null);
  const [subjectError, setSubjectError] = useState<Record<string, string>>({});
  const [quizSubject, setQuizSubject] = useState("");
  const [quizCount, setQuizCount] = useState(20);
  const [quiz, setQuiz] = useState<{
    quizId: string;
    subject: string;
    minutes: number;
    suggested: { count: number; minutes: number; note: string };
    questions: {
      type?: string;
      q: string;
      choices: string[];
      source?: { book: string; page: number | null } | null;
    }[];
  } | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number | string>>({});
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizResult, setQuizResult] = useState<{
    score: number;
    max: number;
    pct: number;
    review: { q: string; picked: number; correct: number; ok: boolean; why: string }[];
  } | null>(null);
  const [quizLeft, setQuizLeft] = useState(0);
  // مسار متدرج: ابدأ مذاكرة → اختار المواد → المادة والوقت
  const [step, setStep] = useState<"start" | "subjects" | "study">("start");
  const [gradesOpen, setGradesOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("mansitk-study-step-v1");
      if (raw === "subjects" || raw === "study") setStep(raw);
      const p = localStorage.getItem("mansitk-study-picked-v1");
      if (p) setPicked(JSON.parse(p) as string[]);
    } catch {
      /* التخزين مش متاح */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("mansitk-study-step-v1", step);
      localStorage.setItem("mansitk-study-picked-v1", JSON.stringify(picked));
    } catch {
      /* التخزين مش متاح */
    }
  }, [step, picked]);

  const mySubjects = useQuery({
    queryKey: ["study-subjects", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("study_subjects" as never)
        .select("id, subject, scope, unit, system, grade")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as {
        id: string;
        subject: string;
        scope: string;
        unit: string | null;
        system: string | null;
        grade: string | null;
      }[];
    },
  });
  const subjectNames = [...new Set((mySubjects.data ?? []).map((r) => r.subject))];


  const subjects = useQuery({
    queryKey: ["subjects-list"],
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from("subjects").select("name").order("name");
      if (error) throw error;
      return (data ?? []).map((s) => s.name as string);
    },
  });

  const allSubjectNames = [...new Set([...(subjects.data ?? []), ...subjectNames])].filter(Boolean);

  const grades = useQuery({
    queryKey: ["study-grades", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("study_grades")
        .select("subject, score, max, pct, recorded_at")
        .order("recorded_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []) as GradeRow[];
    },
  });

  const plans = useQuery({
    queryKey: ["study-plans", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("study_plans")
        .select("id, focus_subject, plan, source, created_at")
        .order("created_at", { ascending: false })
        .limit(6);
      if (error) throw error;
      return data ?? [];
    },
  });

  // تجميع السجل: آخر درجة لكل مادة + اللي قبلها
  const bySubject = new Map<string, GradeRow[]>();
  for (const g of grades.data ?? []) {
    const list = bySubject.get(g.subject) ?? [];
    list.push(g);
    bySubject.set(g.subject, list);
  }
  const stats: SubjectStat[] = [...bySubject.entries()]
    .map(([subject, list]) => {
      const curr = list[0];
      const prev = list[1];
      return {
        subject,
        curr,
        prev,
        delta: prev ? curr.pct - prev.pct : null,
        rank: 0,
      };
    })
    .sort((a, b) => {
      const aDrop = (a.delta ?? 0) <= -3 ? 1 : 0;
      const bDrop = (b.delta ?? 0) <= -3 ? 1 : 0;
      if (aDrop !== bDrop) return bDrop - aDrop;
      return a.curr.pct - b.curr.pct;
    })
    .map((s, i) => ({ ...s, rank: i + 1 }));

  const weakest = stats[0];
  const average = stats.length
    ? Math.round(stats.reduce((sum, s) => sum + s.curr.pct, 0) / stats.length)
    : 0;
  const improved = stats.filter((s) => (s.delta ?? 0) >= 3);
  const latestPlan = (plans.data ?? [])[0];
  const lastRecorded = grades.data?.[0]?.recorded_at ? new Date(grades.data[0].recorded_at) : null;
  const daysSinceRecord = lastRecorded ? (Date.now() - lastRecorded.getTime()) / 86400000 : null;
  const askForResult = stats.length > 0 && ((daysSinceRecord ?? 0) >= 3 || Boolean(latestPlan));

  async function analyse() {
    setAnalysisBusy(true);
    setAnalysisError(null);
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session?.session?.access_token;
      if (!token) throw new Error("لازم تسجل دخول");
      const res = await fetch("/api/study-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "تعذّر التحليل");
      setAnalysis(data.analysis);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : "تعذّر التحليل");
    } finally {
      setAnalysisBusy(false);
    }
  }

  async function toggleSubject(subject: string) {
    // مادة واحدة مفتوحة في نفس الوقت
    if (openSubject === subject) {
      setOpenSubject(null);
      return;
    }
    setOpenSubject(subject);
    if (subjectAnalysis[subject] || subjectBusy) return;
    setSubjectBusy(subject);
    setSubjectError((prev) => ({ ...prev, [subject]: "" }));
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session?.session?.access_token;
      if (!token) throw new Error("لازم تسجل دخول");
      const res = await fetch("/api/study-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ subject }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "تعذّر التحليل");
      const a = data.analysis;
      setSubjectAnalysis((prev) => ({
        ...prev,
        [subject]: { headline: a.headline, priority: a.priority, steps: a.steps ?? [] },
      }));
    } catch (err) {
      setSubjectError((prev) => ({
        ...prev,
        [subject]: err instanceof Error ? err.message : "تعذّر التحليل",
      }));
    } finally {
      setSubjectBusy(null);
    }
  }

  useEffect(() => {
    if (!quiz || quizResult) return;
    if (quizLeft <= 0) return;
    const t = setInterval(() => setQuizLeft((v) => (v > 0 ? v - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [quiz, quizResult, quizLeft]);

  async function startQuiz() {
    if (!quizSubject) {
      toast.error("اختار المادة الأول");
      return;
    }
    setQuizBusy(true);
    setQuizResult(null);
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session?.session?.access_token;
      if (!token) throw new Error("لازم تسجل دخول");
      const res = await fetch("/api/study-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "start", subject: quizSubject, count: quizCount }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "تعذّر توليد الامتحان");
      setQuiz(data);
      setQuizAnswers({});
      setQuizLeft(Math.round((data.minutes || 10) * 60));
      toast.success(`امتحان ${data.questions.length} سؤال — ${data.minutes} دقيقة`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذّر توليد الامتحان");
    } finally {
      setQuizBusy(false);
    }
  }

  async function submitQuiz() {
    if (!quiz) return;
    setQuizBusy(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session?.session?.access_token;
      if (!token) throw new Error("لازم تسجل دخول");
      const answers = quiz.questions.map((q, i) => {
        const v = quizAnswers[i];
        if (q.type === "essay") return String(v ?? "").trim();
        return Number.isInteger(v as number) ? (v as number) : -1;
      });
      const res = await fetch("/api/study-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "grade", quizId: quiz.quizId, answers }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "تعذّر تصحيح الامتحان");
      setQuizResult(data);
      void qc.invalidateQueries({ queryKey: ["study-grades", user?.id] });
      toast.success(`نتيجتك ${data.score} من ${data.max}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذّر تصحيح الامتحان");
    } finally {
      setQuizBusy(false);
    }
  }

  function update(i: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }

  function fillFromStats() {
    if (stats.length === 0) return;
    setRows(
      stats.slice(0, 6).map((s) => ({
        subject: s.subject,
        score: String(s.curr.score),
        max: String(s.curr.max),
      })),
    );
  }

  async function generate() {
    const payload = rows
      .filter((r) => r.subject.trim() && r.score.trim() !== "")
      .map((r) => ({ subject: r.subject.trim(), score: Number(r.score), max: Number(r.max) || 50 }));
    if (payload.length === 0) {
      toast.error("اكتب مادة ودرجتها الأول");
      return;
    }
    setBusy(true);
    const t = toast.loading("بنحلّل درجاتك وتاريخك ونبني الخطة…");
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session?.session?.access_token;
      if (!token) throw new Error("لازم تسجل دخول");
      const res = await fetch("/api/study-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          grades: payload,
          hoursPerDay: Number(hours) || 2,
          daysPerWeek: Number(days) || 6,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "تعذّر بناء الخطة");
      setPlan(data.plan as Plan);
      setSource(String(data.source || ""));
      toast.success(data.source === "ai" ? "الخطة جاهزة ✨" : "الخطة جاهزة", { id: t });
      void qc.invalidateQueries({ queryKey: ["study-grades", user?.id] });
      void qc.invalidateQueries({ queryKey: ["study-plans", user?.id] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذّر بناء الخطة", { id: t });
    } finally {
      setBusy(false);
    }
  }

  async function saveResults() {
    const entries = Object.entries(resultRows)
      .map(([subject, value]) => ({ subject, score: Number(value) }))
      .filter((e) => e.subject && Number.isFinite(e.score) && e.score >= 0);
    if (entries.length === 0) {
      toast.error("اكتب نتيجة مادة واحدة على الأقل");
      return;
    }
    const t = toast.loading("بنسجّل نتيجتك…");
    try {
      const maxBySubject = new Map(stats.map((s) => [s.subject, s.curr.max]));
      const { error } = await supabase.from("study_grades").insert(
        entries.map((e) => {
          const max = maxBySubject.get(e.subject) ?? 50;
          const score = Math.max(0, Math.min(e.score, max));
          return {
            user_id: user?.id,
            subject: e.subject,
            score,
            max,
            pct: Math.round((score / max) * 100),
            source: "result",
          };
        }),
      );
      if (error) throw error;
      setResultRows({});
      void qc.invalidateQueries({ queryKey: ["study-grades", user?.id] });
      toast.success("اتسجلت — شوف تقدمك تحت", { id: t });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذّر التسجيل", { id: t });
    }
  }

  return (
    <AppShell>
      <SectionTitle icon="🎯" title="مساعد الدراسة" />
      <StudyToolsStrip />

      {step === "start" && (
        <div className="mt-3 rounded-2xl bg-card p-5 text-center shadow-card">
          <p className="text-lg font-extrabold">عايز تذاكر؟</p>
          <p className="mt-1 text-xs text-muted-foreground">
            اختار موادك والوقت، والباقي هيظهر لوحده — مش لازم كل حاجة مرة واحدة.
          </p>
          <Button className="mt-3 min-h-11 w-full" onClick={() => setStep("subjects")}>
            ابدأ مذاكرة
          </Button>
        </div>
      )}

      {step === "subjects" && (
        <div className="mt-3 space-y-3 rounded-2xl bg-card p-4 shadow-card">
          <p className="text-sm font-extrabold">اختار المواد اللي عايز تذاكرها</p>
          {allSubjectNames.length === 0 ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">لسه مفيش مواد على حسابك — ضيف مادتك الأول.</p>
              <Link to="/study/subject">
                <Button className="min-h-11 w-full">ضيف مادتك</Button>
              </Link>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {allSubjectNames.map((name) => {
                  const on = picked.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() =>
                        setPicked((prev) => (on ? prev.filter((x) => x !== name) : [...prev, name]))
                      }
                      className={`min-h-9 rounded-xl px-3 text-xs font-bold ${
                        on ? "bg-primary text-primary-foreground" : "bg-surface text-foreground"
                      }`}
                    >
                      {on ? "✓ " : ""}
                      {name}
                    </button>
                  );
                })}
              </div>
              <Button
                className="min-h-11 w-full"
                disabled={picked.length === 0}
                onClick={() => setStep("study")}
              >
                يلا نذاكر ({picked.length})
              </Button>
            </>
          )}
        </div>
      )}

      {step === "study" && <StudyTimer only={picked} />}

      {step === "study" && (
      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">

      {/* ملخص سريع */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-card p-3 text-center shadow-card">
          <p className="text-[11px] text-muted-foreground">موادك</p>
          <p className="text-xl font-extrabold">{stats.length}</p>
        </div>
        <div className="rounded-2xl bg-card p-3 text-center shadow-card">
          <p className="text-[11px] text-muted-foreground">متوسطك</p>
          <p className={`text-xl font-extrabold ${pctColor(average)}`}>{average}%</p>
        </div>
        <div className="rounded-2xl bg-card p-3 text-center shadow-card">
          <p className="text-[11px] text-muted-foreground">أضعف مادة</p>
          <p className="truncate text-sm font-extrabold">{weakest?.subject ?? "—"}</p>
        </div>
      </div>

      {/* جملة الحالة + مهمة النهارده */}
      {stats.length > 0 && (
        <div className="mt-3 rounded-2xl bg-card p-4 shadow-card">
          <p className="text-sm font-extrabold">
            {improved.length > 0 && stats.some((x) => (x.delta ?? 0) <= -3)
              ? `${improved.length} مادة اتحسنت، وفيه مادة نزلت — راجع الترتيب تحت`
              : improved.length > 0
                ? `${improved.length} مادة اتحسنت 👏`
                : stats.some((x) => (x.delta ?? 0) <= -3)
                  ? "فيه مادة نزلت — نبدأ بيها الأسبوع"
                  : "درجاتك ثابتة — محتاجين نكسر الروتين"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            أولوية الأسبوع: <span className="font-bold text-foreground">{stats[0].subject}</span> ({stats[0].curr.pct}%)
          </p>
        </div>
      )}

      {/* تحليل الذكاء الاصطناعي */}
      {stats.length >= 2 && (
        <div className="mt-3 rounded-2xl bg-primary/10 p-4 ring-1 ring-primary/25">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-extrabold">
              <Sparkles className="size-4 text-primary" /> تحليل تقدّمك
            </p>
            <Button size="sm" variant="secondary" onClick={() => void analyse()} disabled={analysisBusy}>
              {analysisBusy ? "بنحلّل…" : analysis ? "حدّث التحليل" : "حلّل بالذكاء الاصطناعي"}
            </Button>
          </div>
          {analysisError && <p className="mt-2 text-[11px] text-destructive">{analysisError}</p>}
          {analysis && (
            <div className="mt-2 space-y-2">
              <p className="text-sm font-bold">{analysis.headline}</p>
              {analysis.improved.length > 0 && (
                <div className="rounded-xl bg-success/10 p-2">
                  <p className="text-[11px] font-bold text-success">اتحسن</p>
                  {analysis.improved.map((r) => (
                    <p key={r.subject} className="text-[11px]">
                      {r.subject}: {r.from}% → {r.to}% — {r.note}
                    </p>
                  ))}
                </div>
              )}
              {analysis.dropped.length > 0 && (
                <div className="rounded-xl bg-destructive/10 p-2">
                  <p className="text-[11px] font-bold text-destructive">نزل</p>
                  {analysis.dropped.map((r) => (
                    <p key={r.subject} className="text-[11px]">
                      {r.subject}: {r.from}% → {r.to}% — {r.note}
                    </p>
                  ))}
                </div>
              )}
              {analysis.priority && (
                <p className="text-xs">
                  <span className="font-bold">أولوية الأسبوع: </span>
                  {analysis.priority}
                </p>
              )}
              {analysis.steps.length > 0 && (
                <ul className="list-disc space-y-0.5 pr-4 text-[11px] text-foreground/80">
                  {analysis.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* كارت النتيجة */}
      {askForResult && (
        <div className="mt-3 rounded-2xl bg-warning/15 p-4 ring-1 ring-warning/30">
          <p className="text-sm font-extrabold">قولي نتيجتك في الامتحان 📝</p>
          <p className="mt-1 text-xs text-foreground/70">
            سجّل درجة آخر امتحان لكل مادة، وإحنا نحسب الفرق ونظبط الخطة الجاية عليه.
          </p>
          <div className="mt-2 space-y-2">
            {stats.slice(0, 6).map((s) => (
              <div key={s.subject} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-xs font-bold">{s.subject}</span>
                <span className="text-[11px] text-muted-foreground">من {s.curr.max}</span>
                <Input
                  inputMode="decimal"
                  value={resultRows[s.subject] ?? ""}
                  onChange={(e) => setResultRows((prev) => ({ ...prev, [s.subject]: e.target.value }))}
                  placeholder="النتيجة"
                  className="h-8 w-20 text-center"
                />
              </div>
            ))}
          </div>
          <Button size="sm" className="mt-3 w-full" onClick={() => void saveResults()}>
            سجّل نتيجتي
          </Button>
        </div>
      )}

      {/* تقدمك — كروت مقفولة، واحد بس مفتوح */}
      {stats.length > 0 && (
        <div className="mt-3 rounded-2xl bg-card p-4 shadow-card">
          <div className="mb-2 flex items-center justify-between">
            <p className="flex items-center gap-2 text-sm font-extrabold">
              <TrendingUp className="size-4 text-success" /> تقدمك
            </p>
            {improved.length > 0 && (
              <span className="rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-bold text-success">
                {improved.length} مادة اتحسنت
              </span>
            )}
          </div>
          <div className="space-y-2">
            {stats.map((s) => {
              const open = openSubject === s.subject;
              const history = (bySubject.get(s.subject) ?? []).slice(0, 6);
              const info = subjectAnalysis[s.subject];
              return (
                <div
                  key={s.subject}
                  className={`rounded-xl bg-surface transition-all duration-300 ${
                    open ? "ring-1 ring-primary/40" : "hover:bg-surface-2"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSubject(s.subject)}
                    className="flex w-full items-center justify-between gap-2 p-3 text-start"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
                        {s.rank}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold">{s.subject}</p>
                        <p className="text-[10px] text-muted-foreground">
                          آخر تحديث {new Date(s.curr.recorded_at).toLocaleDateString("ar-EG")}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 text-xs font-extrabold">
                      <span className={pctColor(s.curr.pct)}>{s.curr.pct}%</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${deltaLabel(s.delta).cls}`}>
                        {deltaLabel(s.delta).text}
                      </span>
                    </div>
                  </button>

                  <div className="px-3">
                    <DeltaBar prev={s.prev ? s.prev.pct : null} now={s.curr.pct} />
                  </div>

                  <div
                    className={`grid overflow-hidden transition-all duration-300 ease-out ${
                      open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                    }`}
                  >
                    <div className="min-h-0">
                      <div className="space-y-2 p-3 pt-2">
                        <div className="rounded-xl bg-background/60 p-2">
                          {subjectBusy === s.subject && (
                            <p className="text-[11px] text-muted-foreground">بنحلّل المادة دي…</p>
                          )}
                          {!subjectBusy && !info && (
                            <p className="text-[11px] text-muted-foreground">
                              {subjectError[s.subject] || "اضغط لتحليل المادة دي بالذكاء الاصطناعي"}
                            </p>
                          )}
                          {info && (
                            <>
                              <p className="text-[11px] font-bold">{info.headline}</p>
                              {info.priority && (
                                <p className="mt-1 text-[11px] text-foreground/80">{info.priority}</p>
                              )}
                              {info.steps.length > 0 && (
                                <ul className="mt-1 list-disc space-y-0.5 pr-4 text-[11px] text-foreground/80">
                                  {info.steps.map((step, i) => (
                                    <li key={i}>{step}</li>
                                  ))}
                                </ul>
                              )}
                            </>
                          )}
                        </div>
                        <div>
                          <p className="mb-1 text-[11px] font-bold text-muted-foreground">تاريخ الدرجات</p>
                          <div className="space-y-1">
                            {history.map((h, i) => (
                              <div key={i} className="flex items-center justify-between text-[11px]">
                                <span className="text-muted-foreground">
                                  {new Date(h.recorded_at).toLocaleDateString("ar-EG")}
                                </span>
                                <span className="font-bold">
                                  {h.score}/{h.max} — {h.pct}%
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {improved.length > 0 && (
            <p className="mt-2 flex items-center gap-1 text-[11px] font-bold text-success">
              <Trophy className="size-3.5" /> تحسّنت في {improved.map((s) => s.subject).join(" و")} — كمّل كده 👏
            </p>
          )}
        </div>
      )}

      {/* امتحن نفسك */}
      <div className="mt-3 rounded-2xl bg-card p-4 shadow-card">
        <p className="text-sm font-extrabold">📝 امتحن نفسك</p>
        <p className="mt-1 text-xs text-muted-foreground">
          الذكاء الاصطناعي بيحدد عدد الأسئلة والوقت حسب آخر درجة ليك في المادة، وتقدر تعدّل العدد قبل ما تبدأ.
        </p>

        {!quiz && (
          <div className="mt-3 space-y-2">
            <select
              value={quizSubject}
              onChange={(e) => {
                setQuizSubject(e.target.value);
                const st = stats.find((x) => x.subject === e.target.value);
                const pct = st?.curr.pct ?? null;
                setQuizCount(pct === null ? 20 : pct < 50 ? 20 : pct < 75 ? 24 : 30);
              }}
              className="h-10 w-full rounded-xl border border-input bg-background px-2 text-sm"
            >
              <option value="">اختار المادة</option>
              {(subjectNames.length ? subjectNames : stats.map((x) => x.subject)).map((name) => {
                const st = stats.find((x) => x.subject === name);
                return (
                  <option key={name} value={name}>
                    {name}
                    {st ? ` — ${st.curr.pct}%` : ""}
                  </option>
                );
              })}
            </select>
            {subjectNames.length === 0 && (
              <Link to="/study/subject">
                <Button variant="secondary" className="min-h-10 w-full">
                  مفيش مواد لسه — ضيف مادتك
                </Button>
              </Link>
            )}

            <div className="flex items-center justify-between rounded-xl bg-surface p-3">
              <span className="text-xs font-bold">عدد الأسئلة</span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => setQuizCount((c) => Math.max(20, c - 1))}>
                  −
                </Button>
                <span className="w-8 text-center text-sm font-extrabold">{quizCount}</span>
                <Button size="sm" variant="secondary" onClick={() => setQuizCount((c) => Math.min(40, c + 1))}>
                  +
                </Button>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              الوقت المقترح: {Math.round(quizCount * 1.5)} دقيقة (بيتظبط على عدد الأسئلة)
            </p>
            <Button className="w-full" onClick={() => void startQuiz()} disabled={quizBusy}>
              {quizBusy ? "بنجهّز الأسئلة…" : "ابدأ الامتحان"}
            </Button>
          </div>
        )}

        {quiz && !quizResult && (
          <div className="mt-3 space-y-3">
            <div className="flex items-center justify-between rounded-xl bg-primary/10 px-3 py-2">
              <span className="text-xs font-bold">{quiz.subject} — {quiz.questions.length} سؤال</span>
              <span className={`text-xs font-extrabold ${quizLeft < 60 ? "text-destructive" : "text-primary"}`}>
                {Math.floor(quizLeft / 60)}:{String(quizLeft % 60).padStart(2, "0")}
              </span>
            </div>
            {quiz.questions.map((q, i) => (
              <div key={i} className="rounded-xl bg-surface p-3">
                <p className="text-xs font-bold">
                  {i + 1}. {q.q}
                </p>
                {q.source && (
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    📖 {q.source.book}
                    {q.source.page ? ` — صفحة ${q.source.page}` : ""}
                  </p>
                )}
                {q.type === "essay" ? (
                  <textarea
                    value={String(quizAnswers[i] ?? "")}
                    onChange={(e) => setQuizAnswers((prev) => ({ ...prev, [i]: e.target.value }))}
                    rows={3}
                    placeholder="اكتب إجابتك هنا…"
                    className="mt-2 w-full rounded-lg border border-input bg-background p-2 text-[11px]"
                  />
                ) : (
                <div className="mt-2 space-y-1">
                  {q.choices.map((c, ci) => (
                    <button
                      key={ci}
                      type="button"
                      onClick={() => setQuizAnswers((prev) => ({ ...prev, [i]: ci }))}
                      className={`block w-full rounded-lg px-2 py-1.5 text-start text-[11px] transition-colors ${
                        quizAnswers[i] === ci ? "bg-primary text-primary-foreground" : "bg-background hover:bg-surface-2"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                )}
              </div>
            ))}
            <Button className="w-full" onClick={() => void submitQuiz()} disabled={quizBusy}>
              {quizBusy ? "بنصحح…" : "سلّم الامتحان"}
            </Button>
          </div>
        )}

        {quizResult && quiz && (
          <div className="mt-3 space-y-2">
            <div className="rounded-xl bg-primary/15 p-3 text-center">
              <p className="text-xs text-muted-foreground">نتيجتك</p>
              <p className="text-2xl font-extrabold">{quizResult.score} / {quizResult.max}</p>
              <p className="text-sm font-bold text-primary">{quizResult.pct}%</p>
            </div>
            {quizResult.review.map((r: any, i) => (
              <div
                key={i}
                className={`rounded-xl p-2 text-[11px] ${
                  r.ok ? "bg-success/10" : r.partial ? "bg-warning/10" : "bg-destructive/10"
                }`}
              >
                <p className="font-bold">{i + 1}. {r.q}</p>
                {r.type === "essay" ? (
                  <p className={r.ok ? "text-success" : r.partial ? "text-warning" : "text-destructive"}>
                    {r.ok ? "إجابة كاملة" : r.partial ? `إجابة جزئية (${r.score})` : "الإجابة مش مكتملة"}
                  </p>
                ) : (
                  <p className={r.ok ? "text-success" : "text-destructive"}>
                    {r.ok ? "صح" : `غلط — الصح: ${quiz!.questions[i].choices[r.correct] ?? ""}`}
                  </p>
                )}
                {r.why && <p className="text-muted-foreground">{r.why}</p>}
              </div>
            ))}
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                setQuiz(null);
                setQuizResult(null);
                setQuizAnswers({});
              }}
            >
              امتحان تاني
            </Button>
          </div>
        )}
      </div>

      {/* إدخال الدرجات — مطوي لحد ما يحتاجه */}
      <div className="mt-3 rounded-2xl bg-card p-4 shadow-card">
        <button
          type="button"
          onClick={() => setGradesOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-start"
        >
          <span className="text-sm font-extrabold">✍️ سجّل درجاتك</span>
          <span className="text-[11px] font-bold text-primary">
            {gradesOpen ? "إخفاء" : stats.length > 0 ? `${stats.length} مادة مسجلة` : "افتح"}
          </span>
        </button>
        {!gradesOpen && (
          <p className="mt-1 text-[11px] text-muted-foreground">
            اكتب درجة المادة من كام، والمنصة تحسب مستواك وتبني الخطة.
          </p>
        )}
        {gradesOpen && (
        <>
        {stats.length > 0 && (
          <button type="button" onClick={fillFromStats} className="mt-2 text-[11px] font-bold text-primary">
            املا آخر درجاتي
          </button>
        )}
        <p className="mb-3 mt-2 text-xs text-muted-foreground">اكتب درجة كل مادة من كام — كل إدخال بيتحفظ بتاريخه.</p>
        <div className="space-y-2">
          {rows.map((r, i) => {
            const score = Number(r.score);
            const max = Number(r.max);
            const pct = max > 0 && Number.isFinite(score) ? Math.round((Math.min(score, max) / max) * 100) : null;
            return (
              <div key={i} className="rounded-xl bg-surface p-2">
                <div className="flex items-center gap-2">
                  <select
                    value={r.subject}
                    onChange={(e) => update(i, { subject: e.target.value })}
                    className="h-9 min-w-0 flex-1 rounded-xl border border-input bg-background px-2 text-sm"
                  >
                    <option value="">اختار المادة</option>
                    {(subjects.data ?? []).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <Input
                    inputMode="decimal"
                    value={r.score}
                    onChange={(e) => update(i, { score: e.target.value })}
                    placeholder="الدرجة"
                    className="h-9 w-16 text-center"
                  />
                  <span className="text-xs text-muted-foreground">من</span>
                  <Input
                    inputMode="numeric"
                    value={r.max}
                    onChange={(e) => update(i, { max: e.target.value })}
                    className="h-9 w-14 text-center"
                  />
                  <button
                    type="button"
                    onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev))}
                    className="text-muted-foreground"
                    aria-label="احذف المادة"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                {pct !== null && (
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-background">
                      <div className={`h-full ${barColor(pct)}`} style={{ width: `${pct}%` }} />
                    </div>
                    <span className={`text-[11px] font-bold ${pctColor(pct)}`}>{pct}%</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() => setRows((prev) => [...prev, { subject: "", score: "", max: "50" }])}
        >
          <Plus className="size-4" /> مادة تانية
        </Button>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <label className="text-xs font-bold">
            ساعات المذاكرة في اليوم
            <Input inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} className="mt-1 h-9" />
          </label>
          <label className="text-xs font-bold">
            أيام في الأسبوع
            <Input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} className="mt-1 h-9" />
          </label>
        </div>

        <Button className="mt-4 w-full" onClick={() => void generate()} disabled={busy}>
          <Sparkles className="size-4" /> {busy ? "بنبني الخطة…" : "حدّث درجاتي واعمل خطة"}
        </Button>
        </>
        )}
      </div>

      {/* الخطة */}
      {plan && (
        <div className="mt-4 space-y-3">
          <div className="rounded-2xl bg-primary/15 p-4 ring-1 ring-primary/30">
            <p className="text-xs font-bold text-primary">تركيز الأسبوع</p>
            <p className="text-lg font-extrabold">{plan.focus}</p>
            <p className="mt-1 text-sm text-foreground/80">{plan.headline}</p>
            {source === "rules" && (
              <p className="mt-2 text-[11px] text-muted-foreground">
                الخطة دي مبنية على درجاتك بقواعد الحساب (الذكاء الاصطناعي مش متاح دلوقتي).
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-card p-4 shadow-card">
            <p className="mb-2 flex items-center gap-2 text-sm font-extrabold">
              <CalendarDays className="size-4" /> جدول الأسبوع
            </p>
            <div className="space-y-3">
              {plan.days.map((d, i) => (
                <div key={i} className="rounded-xl bg-surface p-3">
                  <p className="mb-1 text-xs font-extrabold text-primary">{d.day}</p>
                  <div className="space-y-1">
                    {d.items.map((it, j) => (
                      <div key={j} className="flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold">{it.subject}</p>
                          <p className="text-muted-foreground">{it.task}</p>
                        </div>
                        <span className="shrink-0 rounded-lg bg-primary/15 px-2 py-0.5 font-bold text-primary">
                          {it.minutes} د
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {plan.tips.length > 0 && (
            <div className="rounded-2xl bg-card p-4 shadow-card">
              <p className="mb-1 text-sm font-extrabold">نصايح سريعة</p>
              <ul className="list-disc space-y-1 pr-4 text-xs text-foreground/80">
                {plan.tips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {(plans.data ?? []).length > 0 && (
        <div className="mt-4 rounded-2xl bg-card p-4 shadow-card">
          <p className="mb-2 text-sm font-extrabold">خططك السابقة</p>
          <div className="space-y-1">
            {(plans.data ?? []).map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  setPlan(h.plan as unknown as Plan);
                  setSource(String(h.source || ""));
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2 text-xs"
              >
                <span className="font-bold">{h.focus_subject || "خطة"}</span>
                <span className="text-muted-foreground">
                  {new Date(h.created_at as string).toLocaleDateString("ar-EG")}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      </div>
      )}

      {step === "study" && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">موادك:</span>
          {picked.map((p) => (
            <span key={p} className="rounded-xl bg-surface px-2 py-1 text-xs font-bold">
              {p}
            </span>
          ))}
          <button
            type="button"
            className="text-xs font-bold text-primary underline"
            onClick={() => setStep("subjects")}
          >
            غيّر المواد
          </button>
        </div>
      )}
    </AppShell>
  );
}
