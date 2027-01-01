import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { FileDown, Loader2, RotateCcw, Target } from "lucide-react";
import { exportDocToPdf } from "@/lib/export-pdf";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

type CorrectionRow = {
  id: string;
  created_at: string;
  subject: string | null;
  weak_points: { skill: string; errorType: string; why: string; drill?: { q: string; answer: string } }[] | null;
};
type DrillRow = { skill: string; correct: boolean | null; answered_at: string | null };

type Skill = {
  skill: string;
  subject: string;
  errorType: string;
  why: string;
  times: number;
  lastAt: string;
  drill?: { q: string; answer: string };
  streak: number;
  closed: boolean;
};

export function WeaknessesTool() {
  const { user, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [active, setActive] = useState<Skill | null>(null);
  const [question, setQuestion] = useState<{ q: string; answer: string; steps?: string } | null>(null);
  const [answer, setAnswer] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);

  const lang = (profile as { curriculum_lang?: string | null } | null)?.curriculum_lang || "عربي";

  const load = useCallback(async () => {
    setLoading(true);
    const [corr, drills] = await Promise.all([
      supabase
        .from("exam_corrections")
        .select("id, created_at, subject, weak_points")
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("exam_drills")
        .select("skill, correct, answered_at")
        .order("answered_at", { ascending: false })
        .limit(300),
    ]);

    const map = new Map<string, Skill>();
    for (const row of ((corr.data as CorrectionRow[] | null) ?? [])) {
      for (const w of row.weak_points ?? []) {
        if (!w?.skill) continue;
        const prev = map.get(w.skill);
        if (prev) {
          prev.times += 1;
        } else {
          map.set(w.skill, {
            skill: w.skill,
            subject: row.subject ?? "",
            errorType: w.errorType || "",
            why: w.why || "",
            times: 1,
            lastAt: row.created_at,
            drill: w.drill,
            streak: 0,
            closed: false,
          });
        }
      }
    }

    // حالة كل مهارة من آخر محاولاتها: ٣ صح على التوالي = اتقفلت
    const bySkill = new Map<string, DrillRow[]>();
    for (const d of ((drills.data as DrillRow[] | null) ?? [])) {
      const arr = bySkill.get(d.skill) ?? [];
      arr.push(d);
      bySkill.set(d.skill, arr);
    }
    for (const [skill, rows] of bySkill) {
      const s = map.get(skill);
      if (!s) continue;
      let streak = 0;
      for (const r of rows) {
        if (r.correct) streak += 1;
        else break;
      }
      s.streak = streak;
      s.closed = streak >= 3;
    }

    setSkills([...map.values()].sort((a, b) => Number(a.closed) - Number(b.closed) || b.times - a.times));
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  async function newDrill(s: Skill, avoid?: string) {
    setBusy(true);
    setQuestion(null);
    setAnswer("");
    setRevealed(false);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const t = sess?.session?.access_token;
      if (!t) return toast.error("سجّل دخول الأول");
      const res = await fetch("/api/exam-correct", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify({ drill: { skill: s.skill, errorType: s.errorType, subject: s.subject, lang, avoid } }),
      });
      if (!res.ok) return toast.error("تعذّر توليد سؤال، جرّب تاني");
      const j = await res.json();
      setQuestion(j.drill);
    } catch {
      toast.error("النت فاصل — جرّب تاني");
    } finally {
      setBusy(false);
    }
  }

  async function startDrill(s: Skill) {
    setActive(s);
    if (s.drill?.q) {
      setQuestion({ q: s.drill.q, answer: s.drill.answer });
      setAnswer("");
      setRevealed(false);
      return;
    }
    await newDrill(s);
  }

  async function mark(ok: boolean) {
    if (!active || !user) return;
    await supabase.from("exam_drills").insert({
      user_id: user.id,
      skill: active.skill,
      error_type: active.errorType || null,
      question: { q: question?.q ?? "", answer: question?.answer ?? "", student: answer.slice(0, 2000) },
      answered: true,
      correct: ok,
      answered_at: new Date().toISOString(),
    });
    if (ok) {
      const streak = active.streak + 1;
      if (streak >= 3) {
        toast.success(`«${active.skill}» اتقفلت ✅`);
        setActive(null);
        setQuestion(null);
        void load();
        return;
      }
      setActive({ ...active, streak });
    } else {
      setActive({ ...active, streak: 0 });
    }
    await newDrill(active, question?.q);
  }

  const open = skills.filter((s) => !s.closed);
  const closed = skills.filter((s) => s.closed);

  function exportPdf() {
    const line = (s: Skill) =>
      `• ${s.skill}${s.subject ? ` (${s.subject})` : ""} — ${s.errorType}، ظهرت في ${s.times} امتحان${s.streak > 0 ? `، ${s.streak}/3 صح` : ""}`;
    const sections = [
      {
        heading: "لسه محتاجة شغل",
        lines: open.length ? open.flatMap((s) => [line(s), s.why ? `  السبب: ${s.why}` : ""]) : ["مفيش — كل حاجة اتقفلت."],
      },
      {
        heading: "اتقفلت",
        lines: closed.length ? closed.map(line) : ["لسه مفيش نقطة اتقفلت."],
      },
    ];
    exportDocToPdf("نقاط ضعفي", sections, "منصتك — نقاط الضعف من الامتحانات");
  }

  return (
    <>
      <div className="space-y-4">
        <div className="rounded-3xl bg-card p-5 shadow-card">
          <h1 className="flex items-center gap-2 text-xl font-extrabold">
            <Target className="size-5 text-warning" /> نقاط ضعفي
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            كل نقطة ضعف طلعت من امتحاناتك، ونوع الغلط فيها، وحالتها. اللي تتقفل لازم تجيب ٣ صح على التوالي في التدريب.
          </p>
          {skills.length > 0 && (
            <Button variant="outline" className="mt-3 min-h-10 w-full" onClick={exportPdf}>
              <FileDown className="size-4" /> نزّل نقاط ضعفي PDF
            </Button>
          )}
          {skills.length === 0 && !loading && (
            <p className="mt-3 text-sm text-muted-foreground">
              لسه مفيش امتحانات مصححة.{" "}
              <Link to="/exam" className="font-bold text-primary underline">
                صحّح امتحانك الأول
              </Link>
            </p>
          )}
        </div>

        {loading && (
          <p className="flex items-center gap-2 px-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> بجمع نقاط ضعفك…
          </p>
        )}

        {open.length > 0 && (
          <div className="space-y-2 rounded-3xl bg-card p-5 shadow-card">
            <p className="text-sm font-bold">🔻 لسه محتاجة شغل ({open.length})</p>
            <ul className="space-y-2">
              {open.map((s) => (
                <li key={s.skill} className="rounded-2xl bg-muted/40 p-3">
                  <p className="text-sm font-bold">{s.skill}</p>
                  <p className="text-xs text-muted-foreground">
                    {s.subject ? `${s.subject} · ` : ""}
                    {s.errorType} — ظهرت في {s.times} امتحان
                    {s.streak > 0 ? ` · ${s.streak}/3 صح` : ""}
                  </p>
                  {s.why && <p className="mt-1 text-xs">{s.why}</p>}
                  <Button size="sm" className="mt-2 min-h-9" onClick={() => void startDrill(s)}>
                    درّبني
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {active && (
          <div className="space-y-3 rounded-3xl bg-card p-5 shadow-card">
            <p className="text-sm font-bold">🏋️ {active.skill}</p>
            {busy || !question ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> بجهّز سؤال…
              </p>
            ) : (
              <>
                <p className="text-sm leading-relaxed">{question.q}</p>
                <textarea
                  className="min-h-24 w-full rounded-2xl border border-border bg-background p-3 text-sm"
                  placeholder="اكتب إجابتك…"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                />
                {!revealed ? (
                  <Button className="w-full min-h-11" onClick={() => setRevealed(true)}>
                    شوف الإجابة النموذجية
                  </Button>
                ) : (
                  <>
                    <div className="rounded-2xl bg-success/10 p-3 text-sm">
                      <p className="font-bold">الإجابة النموذجية</p>
                      <p className="mt-1 whitespace-pre-wrap">{question.answer}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button className="min-h-11 flex-1" onClick={() => void mark(true)}>
                        جبتها صح ✓
                      </Button>
                      <Button variant="outline" className="min-h-11 flex-1" onClick={() => void mark(false)}>
                        <RotateCcw className="size-4" /> غلطت
                      </Button>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}

        {closed.length > 0 && (
          <div className="rounded-3xl bg-card p-5 shadow-card">
            <p className="text-sm font-bold">✅ اتقفلت ({closed.length})</p>
            <ul className="mt-2 space-y-1">
              {closed.map((s) => (
                <li key={s.skill} className="flex items-center justify-between rounded-2xl bg-success/10 p-3 text-sm">
                  <span className="font-bold">{s.skill}</span>
                  <Button size="sm" variant="outline" className="min-h-8" onClick={() => void startDrill(s)}>
                    راجعني
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="px-2 pb-2 text-[11px] leading-relaxed text-muted-foreground">
          نقاط الضعف بتتبني من تصحيح امتحاناتك، وحالتها بتتحدث من تدريباتك.
        </p>
      </div>
    </>
  );
}
