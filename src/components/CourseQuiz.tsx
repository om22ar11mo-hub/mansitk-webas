/** أسئلة امتحانات تفاعلية تحت ملفات الكورس: عداد وقت + شريط تقدم + أخطاء + تحليل ذكي */
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronUp, Clock, Sparkles } from "lucide-react";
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

export function CourseQuizzes({ courseId }: { courseId: string }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const quizzes = useQuery({
    queryKey: ["quizzes", courseId],
    queryFn: async () => {
      const { data, error } = await supabase.from("quizzes").select("*, quiz_questions(count)").eq("course_id", courseId).order("created_at");
      if (error) throw error;
      return data ?? [];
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
          return (
            <div key={q.id} className="overflow-hidden rounded-2xl bg-card shadow-card">
              <div className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-extrabold">{q.title}</p>
                  <p className="text-xs text-muted-foreground">{count} سؤال · {q.duration_minutes} دقيقة</p>
                </div>
                <Button size="sm" variant={open ? "secondary" : "default"} onClick={() => setOpenId(open ? null : q.id)}>
                  {open ? <ChevronUp /> : <ChevronDown />}
                  {open ? "اقفل" : "افتح"}
                </Button>
              </div>
              {open && <QuizRunner quizId={q.id} minutes={q.duration_minutes} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function QuizRunner({ quizId, minutes }: { quizId: string; minutes: number }) {
  const { user } = useAuth();
  const analyze = useServerFn(analyzeQuizAttempt);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [left, setLeft] = useState(minutes * 60);
  const [done, setDone] = useState(false);
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const finishing = useRef(false);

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
  const wrong = questions.filter((q) => answers[q.id] != null && answers[q.id] !== q.correct_index).length;
  const score = answered - wrong;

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
        score,
        total,
        weak_topics: weak,
        answers: questions.map((q) => ({ questionId: q.id, chosen: answers[q.id] ?? null })),
      })
      .select("id")
      .single();
    if (error || !data) return toast.error("ماقدرناش نحفظ النتيجة، جرّب تاني");
    setAnalyzing(true);
    try {
      const r = await analyze({ data: { attemptId: data.id } });
      setAnalysis(r.analysis);
    } catch {
      setAnalysis(weak.length ? `راجع: ${weak.join("، ")}` : "عاش يا بطل 🦾");
    } finally {
      setAnalyzing(false);
    }
  }

  if (qs.isLoading) return <p className="p-4 text-center text-sm text-muted-foreground">بنجهّز الأسئلة… ⏳</p>;
  if (total === 0) return <p className="p-4 text-center text-sm text-muted-foreground">لسه مفيش أسئلة هنا 😅</p>;

  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");

  return (
    <div className="border-t border-border p-3">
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

      <div className="space-y-4">
        {questions.map((q, i) => {
          const chosen = answers[q.id];
          return (
            <div key={q.id} className="rounded-xl border border-border p-3">
              <p className="mb-2 text-sm font-extrabold">{i + 1}. {q.question}</p>
              <div className="grid gap-2">
                {q.options.map((opt, oi) => {
                  const isChosen = chosen === oi;
                  const reveal = chosen != null;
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
            </div>
          );
        })}
      </div>

      {!done ? (
        <Button className="mt-4 w-full" onClick={finish} disabled={answered === 0}>سلّم الامتحان ✅</Button>
      ) : (
        <div className="mt-4 space-y-2 rounded-xl bg-surface p-4">
          <p className="text-lg font-extrabold">نتيجتك: {score} / {total}</p>
          <p className="flex items-center gap-1 text-sm font-bold text-primary"><Sparkles className="size-4" />تحليل ذكي لمستواك</p>
          <p className="whitespace-pre-wrap text-sm leading-7">{analyzing ? "بنحلّلك إجاباتك… ثانية يا بطل ⏳" : analysis}</p>
        </div>
      )}
    </div>
  );
}
