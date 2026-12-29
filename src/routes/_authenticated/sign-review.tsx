import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

// مراجعة الأدمن — الحماية الحقيقية في RLS، مش في الصفحة
export const Route = createFileRoute("/_authenticated/sign-review")({ ssr: false, component: Review });

type Slot = { s: number[]; x: number; y: number } | null;
type Row = { id: string; word: string; takes: Slot[][][] };

function Preview({ seq }: { seq: Slot[][] }) {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((v) => (v + 1) % seq.length), 90); return () => clearInterval(t); }, [seq]);
  return (
    <svg viewBox="-5 -5 10 10" className="h-32 w-32 rounded-xl bg-black">
      {seq[i]?.map((h, n) => h && Array.from({ length: 21 }, (_, j) => (
        <circle key={`${n}-${j}`} r=".15" fill={n ? "#fbbf24" : "#38bdf8"} cx={-(h.x + h.s[2 * j])} cy={h.y + h.s[2 * j + 1]} />
      )))}
    </svg>
  );
}

function Review() {
  const { isAdmin, loading } = useAuth();
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState("");

  // الصفحة للأدمن بس — الحماية الحقيقية في RLS، وده قفل للواجهة
  useEffect(() => {
    if (!loading && !isAdmin) void navigate({ to: "/", replace: true });
  }, [loading, isAdmin, navigate]);

  useEffect(() => {
    if (loading || !isAdmin) return;
    void supabase.from("sign_words").select("id, word, takes").eq("status", "pending").limit(50).then(({ data, error }) => {
      if (error) setMsg("التحميل فشل — اتأكد إن ملف SQL اتشغل");
      else setRows(data as unknown as Row[]);
    });
  }, [loading, isAdmin]);

  if (loading) return null;
  if (!isAdmin) return null;
  const decide = async (id: string, status: "approved" | "rejected") => {
    const { data, error } = await supabase.from("sign_words").update({ status }).eq("id", id).select("id");
    if (error || !data?.length) setMsg("مقدرتش أحفظ القرار — لازم حساب أدمن");
    else setRows((r) => r.filter((x) => x.id !== id));
  };
  return (
    <AppShell>
      <div dir="rtl" className="mx-auto max-w-xl space-y-3 px-3 pb-8">
        <h1 className="text-xl font-extrabold">مراجعة الإشارات ({rows.length})</h1>
        {msg && <p className="font-bold text-destructive">{msg}</p>}
        {rows.map((r) => (
          <div key={r.id} className="rounded-3xl bg-card p-3 shadow-card">
            <p className="text-lg font-extrabold">{r.word}</p>
            <div className="my-2 flex flex-wrap gap-2">{r.takes.map((t, i) => <Preview key={i} seq={t} />)}</div>
            <div className="flex gap-2">
              <button className="min-h-11 flex-1 rounded-2xl bg-primary font-bold text-primary-foreground" onClick={() => void decide(r.id, "approved")}>اعتمد</button>
              <button className="min-h-11 flex-1 rounded-2xl bg-muted font-bold" onClick={() => void decide(r.id, "rejected")}>ارفض</button>
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
