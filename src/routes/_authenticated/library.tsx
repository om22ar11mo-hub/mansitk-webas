import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FileText, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/library")({
  head: () => ({
    meta: [
      { title: "مكتبة الملفات | ابدأ للتعلم" },
      { name: "description", content: "حمّل كتب ومذكرات PDF لكل المواد من مكتبة منصة ابدأ للتعلم." },
      { property: "og:title", content: "مكتبة الملفات | ابدأ للتعلم" },
      { property: "og:description", content: "مكتبة كتب ومذكرات PDF للطلاب." },
    ],
  }),
  component: Library,
});

function Library() {
  const [q, setQ] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["books"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("books")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const books = (data ?? []).filter((b) =>
    q.trim() ? `${b.title} ${b.subject}`.includes(q.trim()) : true,
  );

  async function open(path: string) {
    const { data, error } = await supabase.storage.from("books").createSignedUrl(path, 60 * 60);
    if (error || !data) {
      toast.error("تعذّر فتح الملف");
      return;
    }
    window.open(data.signedUrl, "_blank", "noreferrer");
  }


  return (
    <AppShell>
      <SectionTitle icon="📚" title="مكتبة الملفات" />
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="ابحث في المكتبة..."
        className="mb-4"
      />
      {isLoading ? (
        <p className="text-center text-sm text-muted-foreground">جاري التحميل...</p>
      ) : books.length === 0 ? (
        <EmptyState text="لا توجد ملفات" />
      ) : (
        <div className="space-y-3">
          {books.map((b) => (
            <div key={b.id} className="rounded-2xl bg-card p-4 shadow-card">
              <div className="flex items-start gap-3">
                <FileText className="mt-1 size-6 text-primary" />
                <div className="flex-1">
                  <p className="font-bold">{b.title}</p>
                  <p className="text-xs text-muted-foreground">{b.subject}</p>
                </div>
              </div>
              <Button className="mt-3 w-full" onClick={() => open(b.file_url)}>
                <Download className="size-4" /> فتح / تحميل
              </Button>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
