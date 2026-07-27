import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, EmptyState } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { DEVELOPERS } from "@/lib/consts";

export const Route = createFileRoute("/_authenticated/support")({
  head: () => ({
    meta: [
      { title: "الدعم الفني | ابدأ للتعلم" },
      { name: "description", content: "أرسل طلب دعم فني وتابع ردود فريق منصة ابدأ للتعلم." },
      { property: "og:title", content: "الدعم الفني | ابدأ للتعلم" },
      { property: "og:description", content: "فريق الدعم جاهز لمساعدتك في أي وقت." },
    ],
  }),
  component: Support,
});

function Support() {
  const { user, profile } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: tickets } = useQuery({
    queryKey: ["my-tickets", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_tickets")
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !message.trim() || !user) {
      toast.error("العنوان والرسالة مطلوبان");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("support_tickets").insert({
      user_id: user.id,
      student_name: profile?.name ?? "طالب",
      subject: subject.trim(),
      message: message.trim(),
    });
    setBusy(false);
    if (error) {
      toast.error("تعذّر إرسال الطلب");
      return;
    }
    setSubject("");
    setMessage("");
    setOpen(false);
    toast.success("تم إرسال طلب الدعم ✅");
    qc.invalidateQueries({ queryKey: ["my-tickets"] });
  }

  return (
    <AppShell>
      <h2 className="mb-3 text-lg font-extrabold">🎧 الدعم الفني</h2>

      <div className="mb-4 rounded-2xl bg-welcome-gradient p-4 shadow-card">
        <p className="font-extrabold text-primary-foreground">محتاج مساعدة؟</p>
        <p className="mt-1 text-sm text-primary-foreground/85">
          فريق الدعم هيرد عليك في أسرع وقت ممكن.
        </p>
      </div>

      <Button className="mb-4 w-full" onClick={() => setOpen((o) => !o)}>
        {open ? "إغلاق" : "➕ إرسال طلب دعم جديد"}
      </Button>

      {open && (
        <form onSubmit={submit} className="mb-5 space-y-3 rounded-2xl bg-card p-4 shadow-card">
          <Input placeholder="عنوان المشكلة" value={subject} onChange={(e) => setSubject(e.target.value)} />
          <Textarea
            placeholder="اشرح مشكلتك بالتفصيل..."
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <Button type="submit" disabled={busy} className="w-full">
            إرسال
          </Button>
        </form>
      )}

      {(tickets ?? []).length === 0 ? (
        <EmptyState text="لا توجد طلبات دعم" />
      ) : (
        <div className="space-y-3">
          {(tickets ?? []).map((t) => (
            <div key={t.id} className="rounded-2xl bg-card p-4 shadow-card">
              <div className="flex items-center justify-between">
                <p className="font-bold">{t.subject}</p>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    t.status === "open" ? "bg-warning/20 text-warning" : "bg-success/20 text-success"
                  }`}
                >
                  {t.status === "open" ? "قيد المراجعة" : "تم الرد"}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{t.message}</p>
              {t.admin_reply && (
                <p className="mt-2 rounded-lg bg-surface-2 p-2 text-sm">
                  <span className="font-bold">رد الإدارة: </span>
                  {t.admin_reply}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      <h3 className="mt-6 mb-2 text-base font-extrabold">📞 تواصل مع المطورين</h3>
      <div className="space-y-2">
        {DEVELOPERS.map((d) => (
          <div key={d.phone} className="flex items-center justify-between rounded-2xl bg-card p-3">
            <div>
              <p className="font-bold">{d.name}</p>
              <p className="text-xs text-muted-foreground" dir="ltr">
                {d.phone}
              </p>
            </div>
            <Button asChild size="sm" variant="secondary">
              <a href={`https://wa.me/2${d.phone}`} target="_blank" rel="noreferrer">
                واتساب
              </a>
            </Button>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
