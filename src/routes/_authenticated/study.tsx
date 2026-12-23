import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, Sparkles, CalendarDays } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, SectionTitle } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/study")({
  head: () => ({
    meta: [
      { title: "مساعد الدراسة | منصتك" },
      { description: "اكتب درجاتك ويطلعلك جدول مذاكرة أسبوعي مركّز على أضعف موادك." } as never,
      { name: "description", content: "مساعد الدراسة الشخصي: درجاتك → خطة أسبوعية تركّز على موادك الصعبة." },
      { property: "og:title", content: "مساعد الدراسة | منصتك" },
      { property: "og:description", content: "درجاتك → جدول أسبوعي + تركيز على أضعف مادة." },
    ],
  }),
  component: StudyPage,
});

type Row = { subject: string; score: string; max: string };
type PlanItem = { subject: string; minutes: number; task: string };
type Plan = { focus: string; headline: string; days: { day: string; items: PlanItem[] }[]; tips: string[] };

const EMPTY: Row[] = [
  { subject: "", score: "", max: "50" },
  { subject: "", score: "", max: "50" },
  { subject: "", score: "", max: "50" },
];

function StudyPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [rows, setRows] = useState<Row[]>(EMPTY);
  const [hours, setHours] = useState("2");
  const [days, setDays] = useState("6");
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [source, setSource] = useState<string>("");

  const subjects = useQuery({
    queryKey: ["subjects-list"],
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from("subjects").select("name").order("name");
      if (error) throw error;
      return (data ?? []).map((s) => s.name as string);
    },
  });

  const history = useQuery({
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

  function update(i: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }

  async function generate() {
    const grades = rows
      .filter((r) => r.subject.trim() && r.score.trim() !== "")
      .map((r) => ({ subject: r.subject.trim(), score: Number(r.score), max: Number(r.max) || 50 }));
    if (grades.length === 0) {
      toast.error("اكتب مادة ودرجتها الأول");
      return;
    }
    setBusy(true);
    const t = toast.loading("بنحلّل درجاتك ونبني الخطة…");
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session?.session?.access_token;
      if (!token) throw new Error("لازم تسجل دخول");
      const res = await fetch("/api/study-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          grades,
          hoursPerDay: Number(hours) || 2,
          daysPerWeek: Number(days) || 6,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "تعذّر بناء الخطة");
      setPlan(data.plan as Plan);
      setSource(String(data.source || ""));
      toast.success(data.source === "ai" ? "الخطة جاهزة ✨" : "الخطة جاهزة", { id: t });
      void qc.invalidateQueries({ queryKey: ["study-plans", user?.id] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذّر بناء الخطة", { id: t });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <SectionTitle icon="🎯" title="مساعد الدراسة" />

      <div className="rounded-2xl bg-card p-4 shadow-card">
        <p className="mb-1 text-sm font-extrabold">درجاتك آخر مرة</p>
        <p className="mb-3 text-xs text-muted-foreground">
          اكتب درجة كل مادة من كام، وإحنا نظبط لك الأسبوع على أضعف المواد.
        </p>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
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
          ))}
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
            <Input
              inputMode="decimal"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              className="mt-1 h-9"
            />
          </label>
          <label className="text-xs font-bold">
            أيام في الأسبوع
            <Input
              inputMode="numeric"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="mt-1 h-9"
            />
          </label>
        </div>

        <Button className="mt-4 w-full" onClick={() => void generate()} disabled={busy}>
          <Sparkles className="size-4" /> {busy ? "بنبني الخطة…" : "اعمل لي الخطة"}
        </Button>
      </div>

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

      {(history.data ?? []).length > 0 && (
        <div className="mt-4 rounded-2xl bg-card p-4 shadow-card">
          <p className="mb-2 text-sm font-extrabold">خططك السابقة</p>
          <div className="space-y-1">
            {(history.data ?? []).map((h) => (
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
    </AppShell>
  );
}
