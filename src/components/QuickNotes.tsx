import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Maximize2, Minimize2, NotebookPen, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type PanelSize = "compact" | "medium" | "large";

const SIZE_CLASSES: Record<PanelSize, string> = {
  compact: "h-[42vh] max-h-[360px]",
  medium: "h-[62vh] max-h-[560px]",
  large: "h-[82vh] max-h-[760px]",
};

export function QuickNotes() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<PanelSize>("medium");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function saveNote() {
    if (!user || !body.trim()) return toast.error("اكتب أي حاجة الأول يا بطل 😅");
    setBusy(true);
    const { error } = await supabase.from("private_notes").insert({
      user_id: user.id,
      title: title.trim(),
      body: body.trim(),
    });
    setBusy(false);
    if (error) return toast.error("تعذّر حفظ الملاحظة");
    setTitle("");
    setBody("");
    void qc.invalidateQueries({ queryKey: ["private-notes"] });
    toast.success("اتسجلت في جيبك يا سيدي 🦾 عشان متقولش نسيت 🌚");
  }

  return (
    <>
      <Button
        type="button"
        size="icon"
        aria-label="ملاحظة سريعة"
        title="ملاحظة سريعة"
        onClick={() => setOpen(true)}
        className="fixed bottom-40 left-4 z-40 hidden size-13 rounded-full shadow-card sm:inline-flex"
      >
        <NotebookPen className="size-6" />
      </Button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-background/60 p-3 backdrop-blur-sm sm:items-center">
          <section
            aria-label="ملاحظة سريعة"
            className={cn(
              "flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-card transition-[height]",
              SIZE_CLASSES[size],
            )}
          >
            <header className="flex items-center justify-between border-b border-border p-3">
              <h2 className="font-extrabold">اكتب ورا المستر علطول 📝</h2>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant={size === "compact" ? "secondary" : "ghost"}
                  aria-label="حجم صغير"
                  title="حجم صغير"
                  onClick={() => setSize("compact")}
                >
                  <Minimize2 />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant={size === "medium" ? "secondary" : "ghost"}
                  aria-label="حجم متوسط"
                  title="حجم متوسط"
                  onClick={() => setSize("medium")}
                >
                  <NotebookPen />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant={size === "large" ? "secondary" : "ghost"}
                  aria-label="حجم كبير"
                  title="حجم كبير"
                  onClick={() => setSize("large")}
                >
                  <Maximize2 />
                </Button>
                <Button type="button" size="icon" variant="ghost" aria-label="إغلاق" onClick={() => setOpen(false)}>
                  <X />
                </Button>
              </div>
            </header>
            <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
              <Input placeholder="عنوان (اختياري)" value={title} onChange={(event) => setTitle(event.target.value)} />
              <Textarea
                autoFocus
                placeholder="اكتب ملاحظتك هنا..."
                value={body}
                onChange={(event) => setBody(event.target.value)}
                className="min-h-0 flex-1 resize-none"
              />
              <Button type="button" disabled={busy} onClick={() => void saveNote()}>
                {busy ? "جاري الحفظ…" : "حفظ في ملاحظاتي"}
              </Button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}