import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell, SectionTitle } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { GRADES } from "@/lib/consts";

export const Route = createFileRoute("/_authenticated/study_/subject")({
  head: () => ({ meta: [{ title: "ضيف مادتك 🎯 | منصتك" }] }),
  component: AddSubjectPage,
});

const SYSTEMS = ["البكالوريا", "الثانوية العامة", "الأزهر"] as const;
const SCOPES = [
  { id: "term1", label: "الترم الأول كله" },
  { id: "both", label: "الترمين" },
  { id: "unit", label: "وحدة معينة" },
] as const;
const UNITS = ["الوحدة الأولى", "الوحدة الثانية", "الوحدة الثالثة", "الوحدة الرابعة"] as const;

function AddSubjectPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [names, setNames] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [system, setSystem] = useState<string>("البكالوريا");
  const [grade, setGrade] = useState<string>("الصف الثاني الثانوي");
  const [scope, setScope] = useState<string>("term1");
  const [unit, setUnit] = useState<string>("الوحدة الأولى");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from("subjects").select("name").order("name");
      setNames(((data ?? []) as { name: string }[]).map((s) => s.name));
    })();
  }, []);

  async function save() {
    const name = subject.trim();
    if (!name) {
      toast.error("اكتب اسم المادة");
      return;
    }
    if (!user) return;
    setBusy(true);
    const { error } = await supabase.from("study_subjects" as never).insert({
      user_id: user.id,
      subject: name,
      system,
      grade,
      scope,
      unit: scope === "unit" ? unit : null,
    } as never);
    setBusy(false);
    if (error) {
      toast.error("تعذّر حفظ المادة — جرّب تاني");
      return;
    }
    toast.success("اتضافت — يلا نذاكر");
    void navigate({ to: "/study" });
  }

  return (
    <AppShell>
      <SectionTitle icon="➕" title="ضيف مادتك" />
      <div className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
        <div>
          <p className="mb-1 text-xs font-bold">المادة</p>
          <Input
            placeholder="مثال: كيمياء"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            list="subjects-list"
          />
          <datalist id="subjects-list">
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>

        <div>
          <p className="mb-1 text-xs font-bold">النظام</p>
          <div className="grid grid-cols-3 gap-2">
            {SYSTEMS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSystem(s)}
                className={`min-h-10 rounded-xl px-2 text-xs font-bold ${
                  system === s ? "bg-primary text-primary-foreground" : "bg-surface text-foreground ring-1 ring-border/50"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-1 text-xs font-bold">الصف</p>
          <div className="grid grid-cols-1 gap-2">
            {GRADES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGrade(g)}
                className={`min-h-10 rounded-xl px-3 text-xs font-bold ${
                  grade === g ? "bg-primary text-primary-foreground" : "bg-surface text-foreground ring-1 ring-border/50"
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-1 text-xs font-bold">الامتحان على إيه؟</p>
          <div className="space-y-2">
            {SCOPES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setScope(s.id)}
                className={`flex min-h-10 w-full items-center justify-between rounded-xl px-3 text-xs font-bold ${
                  scope === s.id ? "bg-primary text-primary-foreground" : "bg-surface text-foreground ring-1 ring-border/50"
                }`}
              >
                <span>{s.label}</span>
                <span>{scope === s.id ? "✓" : ""}</span>
              </button>
            ))}
          </div>
        </div>

        {scope === "unit" && (
          <div>
            <p className="mb-1 text-xs font-bold">أي وحدة؟</p>
            <div className="grid grid-cols-2 gap-2">
              {UNITS.map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnit(u)}
                  className={`min-h-10 rounded-xl px-2 text-xs font-bold ${
                    unit === u ? "bg-primary text-primary-foreground" : "bg-surface text-foreground ring-1 ring-border/50"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
        )}

        <Button className="min-h-11 w-full" disabled={busy} onClick={() => void save()}>
          {busy ? "بنحفظ…" : "احفظ المادة"}
        </Button>
      </div>
    </AppShell>
  );
}
