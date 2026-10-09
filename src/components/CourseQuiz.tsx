/** أسئلة امتحانات تفاعلية تحت ملفات الكورس: محاولة واحدة فقط + عداد وقت + مراجعة الإجابات + تحليل ذكي */
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ChevronDown, ChevronUp, Clock, Lock, Sparkles, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { analyzeQuizAttempt } from "@/lib/quiz.functions";
import { SectionTitle } from "@/components/AppShell";

interface Question {
  id: string;
  question: string;
  options: string[];
  correct_index: number;
  topic: string | null;
}

interface Attempt {
  id: string;
  quiz_id: string;
  score: number;
  total: number;
  answers: unknown;
  analysis: string | null;
}

export function CourseQuizzes({ courseId }: { courseId: string }) {
  const { user } = useAuth();
  const [openId, setOpenId] = useState<string | null>(null);
  const quizzes = useQuery({
    queryKey: ["quizzes", courseId],
    queryFn: async () => {
      const { data, error } = await supabase.from("quizzes").select("*, quiz_questions(count)").eq("course_id", courseId).order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });
  const ids = (quizzes.data ?? []).map((q) => q.id);
  const attempts = useQuery({
    queryKey: ["my-quiz-attempts", courseId, user?.id, ids.join(",")],
    enabled: !!user && ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("quiz_attempts").select("id, quiz_id, score, total, answers, analysis").eq("user_id", user!.id).in("quiz_id", ids).order("created_at");
      if (error) throw error;
      const map: Record<string, Attempt> = {};
      for (const a of (data ?? []) as Attempt[]) if (!map[a.quiz_id]) map[a.quiz_id] = a;
      return map;
    },
  });
  if (!quizzes.data || quizzes.data.length === 0) return null;

  return (
    <div className="mt-7">
      <SectionTitle icon="📝" title="أسئلة امتحانات وتطبيقات تفاعلية" />
      <div className="space-y-3">
        {quizzes.data.map((q) => {
          const count = (q.quiz_questions as unknown as { count: number }[])?.[0]?.count ?? 0;
          const open = openId === q.id;
          const att = attempts.data?.[q.id];
          return (
            <div key={q.id} className="overflow-hidden rounded-2xl bg-card shadow-card">
              <div className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-extrabold">{q.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {count} سؤال · {q.duration_minutes} دقيقة
                    {att && <span className="mr-2 font-bold text-primary">✅ امتحنته · {att.score}/{att.total}</span>}
                  </p>
                </div>
                <Button size="sm" variant={open ? "secondary" : "default"} onClick={() => setOpenId(open ? null : q.id)}>
                  {open ? <ChevronUp /> : att ? <Lock /> : <ChevronDown />}
                  {open ? "اقفل" : att ? "نتيجتك" : "ابدأ"}
                </Button>
              </div>
              {open && !attempts.isLoading && (
                <QuizRunner quizId={q.id} minutes={q.duration_minutes} existing={att ?? null} courseId={courseId} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function QuizRunner({ quizId, minutes, existing, courseId }: { quizId: string; minutes: number; existing: Attempt | null; courseId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const analyze = useServerFn(analyzeQuizAttempt);
  const [answers, setAnswers] = useState<Record<string, number>>(() => {
    const m: Record<string, number> = {};
    if (existing && Array.isArray(existing.answers)) {
      for (const a of existing.answers as { questionId: string; chosen: number | null }[]) if (a.chosen != null) m[a.questionId] = a.chosen;
    }
    return m;
  });
  const [left, setLeft] = useState(minutes * 60);
  const [done, setDone] = useState(!!existing);
  const [analysis, setAnalysis] = useState<string | null>(existing?.analysis ?? null);
  const [analyzing, setAnalyzing] = useState(false);
  const finishing = useRef(!!existing);

  const qs = useQuery({
    queryKey: ["quiz-questions", quizId],
    queryFn: async () => {
      const { data, error } = await supabase.from("quiz_questions").select("*").eq("quiz_id", quizId).order("position").order("created_at");
      if (error) throw error;
      return (data ?? []) as Question[];
    },
  });
  const questions = qs.data ?? [];
  const total = questions.length;
  const answered = Object.keys(answers).length;
  const correct = questions.filter((q) => answers[q.id] === q.correct_index).length;
  const wrong = questions.filter((q) => answers[q.id] != null && answers[q.id] !== q.correct_index).length;

  // لو امتحن قبل كده ومفيش تحليل محفوظ، نطلبه مرة واحدة
  useEffect(() => {
    if (existing && !existing.analysis) void runAnalysis(existing.id);
  }, []);

  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [done]);

  useEffect(() => {
    if (left === 0 && !done && total > 0) {
      toast("الوقت خلص ⏰ هنصحّحلك اللي حليته");
      void finish();
    }
  }, [left]);

  async function runAnalysis(id: string) {
    setAnalyzing(true);
    try {
      const r = await analyze({ data: { attemptId: id } });
      setAnalysis(r.analysis);
    } catch {
      setAnalysis("ماقدرناش نطلع التحليل دلوقتي، افتح الامتحان تاني بعد شوية.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function finish() {
    if (finishing.current || !user) return;
    finishing.current = true;
    setDone(true);
    const weak = Array.from(
      new Set(questions.filter((q) => answers[q.id] !== q.correct_index).map((q) => q.topic?.trim() || q.question.slice(0, 40))),
    );
    const { data, error } = await supabase
      .from("quiz_attempts")
      .insert({
        quiz_id: quizId,
        user_id: user.id,
        score: correct,
        total,
        weak_topics: weak,
        answers: questions.map((q) => ({ questionId: q.id, chosen: answers[q.id] ?? null })),
      })
      .select("id")
      .single();
    if (error || !data) return toast.error("ماقدرناش نحفظ النتيجة، جرّب تاني");
    void qc.invalidateQueries({ queryKey: ["my-quiz-attempts", courseId] });
    await runAnalysis(data.id);
  }

  if (qs.isLoading) return <p className="p-4 text-center text-sm text-muted-foreground">بنجهّز الأسئلة… ⏳</p>;
  if (total === 0) return <p className="p-4 text-center text-sm text-muted-foreground">لسه مفيش أسئلة هنا 😅</p>;

  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const pct = Math.round((correct / total) * 100);

  return (
    <div className="border-t border-border p-3">
      {done ? (
        <div className="mb-4 overflow-hidden rounded-2xl bg-gradient-to-br from-primary/15 to-surface p-4">
          <div className="flex items-center gap-4">
            <div className="grid size-20 shrink-0 place-items-center rounded-full border-4 border-primary bg-card">
              <span className="text-xl font-extrabold text-primary">{pct}%</span>
            </div>
            <div className="flex-1 space-y-1">
              <p className="text-lg font-extrabold">نتيجتك: {correct} / {total}</p>
              <p className="flex items-center gap-1 text-sm text-primary"><CheckCircle2 className="size-4" /> صح: {correct}</p>
              <p className="flex items-center gap-1 text-sm text-destructive"><XCircle className="size-4" /> غلط أو مش متجاوب: {total - correct}</p>
              <p className="flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3" /> الامتحان ده اتقفل، مسموح بمحاولة واحدة بس</p>
            </div>
          </div>
          <div className="mt-4 rounded-xl bg-card p-3">
            <p className="mb-1 flex items-center gap-1 text-sm font-bold text-primary"><Sparkles className="size-4" />تحليل ذكي لمستواك</p>
            <p className="whitespace-pre-wrap text-sm leading-7">{analyzing ? "بنحلّلك إجاباتك على محتوى الكورس… ثانية يا بطل ⏳" : analysis}</p>
          </div>
        </div>
      ) : (
        <div className="sticky top-20 z-10 mb-3 space-y-2 rounded-xl bg-surface p-3">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className={`flex items-center gap-1 ${left < 60 ? "text-destructive" : "text-primary"}`} dir="ltr">
              <Clock className="size-4" />{mm}:{ss}
            </span>
            <span>جاوبت {answered} من {total}</span>
            <span className="text-destructive">أخطاء: {wrong}</span>
            <span className="text-muted-foreground">باقي {total - answered}</span>
          </div>
          <Progress value={(answered / total) * 100} />
        </div>
      )}

      <div className="space-y-4">
        {questions.map((q, i) => {
          const chosen = answers[q.id];
          const reveal = chosen != null || done;
          const ok = chosen === q.correct_index;
          return (
            <div key={q.id} className={`rounded-xl border p-3 ${!done ? "border-border" : ok ? "border-primary/50" : "border-destructive/50"}`}>
              <p className="mb-2 text-sm font-extrabold">{i + 1}. {q.question}</p>
              <div className="grid gap-2">
                {q.options.map((opt, oi) => {
                  const isChosen = chosen === oi;
                  const cls = !reveal
                    ? "bg-muted hover:bg-muted/70"
                    : oi === q.correct_index
                      ? "bg-primary text-primary-foreground"
                      : isChosen
                        ? "bg-destructive text-destructive-foreground"
                        : "bg-muted opacity-60";
                  return (
                    <button
                      key={oi}
                      type="button"
                      disabled={reveal || done}
                      onClick={() => setAnswers((a) => ({ ...a, [q.id]: oi }))}
                      className={`rounded-lg px-3 py-2 text-right text-sm font-semibold transition-colors ${cls}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              {done && chosen == null && <p className="mt-2 text-xs font-bold text-destructive">ماجاوبتش على السؤال ده</p>}
            </div>
          );
        })}
      </div>

      {!done && (
        <Button className="mt-4 w-full" onClick={finish} disabled={answered === 0}>سلّم الامتحان ✅</Button>
      )}
    </div>
  );
}
