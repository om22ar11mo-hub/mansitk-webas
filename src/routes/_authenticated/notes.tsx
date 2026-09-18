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
import { Trash2, Lock } from "lucide-react";

export const Route = createFileRoute("/_authenticated/notes")({
  head: () => ({
    meta: [
      { title: "ملاحظاتي الخاصة | ابدأ للتعلم" },
      { name: "description", content: "دفتر ملاحظات خاص بك بالكامل داخل منصة ابدأ للتعلم." },
      { property: "og:title", content: "ملاحظاتي الخاصة | ابدأ للتعلم" },
      { property: "og:description", content: "اكتب ملاحظاتك بسرية تامة — لا يراها أحد غيرك." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: NotesPage,
});

function NotesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  const notes = useQuery({
    queryKey: ["private-notes", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("private_notes")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() || !user) {
      toast.error("اكتب ملاحظتك الأول");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("private_notes").insert({
      user_id: user.id,
      title: title.trim(),
      body: body.trim(),
    });
    setBusy(false);
    if (error) {
      toast.error("تعذّر حفظ الملاحظة");
      return;
    }
    setTitle("");
    setBody("");
    toast.success("اتحفظت ✅");
    qc.invalidateQueries({ queryKey: ["private-notes"] });
  }

  return (
    <AppShell>
      <h2 className="mb-2 text-lg font-extrabold">📝 ملاحظاتي</h2>
      <p className="mb-4 flex items-center gap-1.5 rounded-xl bg-surface-2 p-3 text-xs text-muted-foreground">
        <Lock className="size-4 shrink-0" />
        ملاحظاتك سرية تمامًا — مفيش مشرف ولا إدارة تقدر تشوفها، إنت بس.
      </p>

      <form onSubmit={addNote} className="mb-5 space-y-3 rounded-2xl bg-card p-4 shadow-card">
        <Input placeholder="عنوان (اختياري)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Textarea
          placeholder="اكتب ملاحظتك هنا..."
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <Button type="submit" disabled={busy} className="w-full">
          حفظ الملاحظة
        </Button>
      </form>

      {(notes.data ?? []).length === 0 ? (
        <EmptyState text="لا توجد ملاحظات بعد" />
      ) : (
        <div className="space-y-3">
          {(notes.data ?? []).map((n) => (
            <div key={n.id} className="rounded-2xl bg-card p-4 shadow-card">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {n.title && <p className="font-bold">{n.title}</p>}
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">{n.body}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {new Date(n.created_at).toLocaleString("ar-EG")}
                  </p>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="حذف الملاحظة"
                  onClick={async () => {
                    const { error } = await supabase.from("private_notes").delete().eq("id", n.id);
                    if (error) return toast.error("تعذّر الحذف");
                    toast.success("تم الحذف");
                    qc.invalidateQueries({ queryKey: ["private-notes"] });
                  }}
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
