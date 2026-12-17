import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FileText, Download, BookOpen } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { countBookDownload } from "@/lib/book-stats";
import { getPlatformFileUrl } from "@/lib/api/storage.functions";

export const Route = createFileRoute("/_authenticated/library")({
  head: () => ({
    meta: [
      { title: "مكتبة الملفات | منصتك" },
      { name: "description", content: "حمّل كتب ومذكرات PDF لكل المواد من مكتبة منصتك." },
      { property: "og:title", content: "مكتبة الملفات | منصتك" },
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

  async function download(path: string, title: string, bookId: string) {
    const { url } = await getPlatformFileUrl({
      data: { key: path, expiresInSeconds: 60 * 60 * 12, downloadName: `${title}.pdf` },
    }).catch(() => ({ url: "" }));
    if (!url) {
      toast.error("تعذّر تحميل الملف");
      return;
    }
    // رابط مباشر — يشتغل مع أي حجم كتاب بدون تحميله في الذاكرة
    const a = document.createElement("a");
    a.href = url;
    a.rel = "noreferrer";
    a.click();
    void countBookDownload(bookId);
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
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button asChild>
                  <Link to="/read/$bookId" params={{ bookId: b.id }}>
                    <BookOpen className="size-4" /> قراءة
                  </Link>
                </Button>
                <Button variant="secondary" onClick={() => download(b.file_url, b.title, b.id)}>
                  <Download className="size-4" /> تحميل
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}

