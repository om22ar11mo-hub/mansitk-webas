import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";
import { ArrowRight, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { logActivity } from "@/lib/activity";

export const Route = createFileRoute("/_authenticated/read/$bookId")({
  head: () => ({
    meta: [
      { title: "قراءة الكتاب | ابدأ للتعلم" },
      { name: "description", content: "اقرأ الكتاب مباشرة داخل منصة ابدأ للتعلم أو حمّله على جهازك." },
      { property: "og:title", content: "قراءة الكتاب | ابدأ للتعلم" },
      { property: "og:description", content: "قراءة وتحميل كتب المنصة بصيغة PDF." },
    ],
  }),
  component: Reader,
});

function Reader() {
  const { bookId } = useParams({ from: "/_authenticated/read/$bookId" });
  const { user } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ["book", bookId],
    queryFn: async () => {
      const { data: book, error } = await supabase
        .from("books")
        .select("*")
        .eq("id", bookId)
        .maybeSingle();
      if (error) throw error;
      if (!book) return null;
      const { data: signed } = await supabase.storage
        .from("books")
        .createSignedUrl(book.file_url, 60 * 60);
      return { book, url: signed?.signedUrl ?? "" };
    },
  });

  useEffect(() => {
    if (data?.book && user) void logActivity(user.id, "قرأ كتاب", data.book.title);
  }, [data?.book, user]);

  async function download() {
    if (!data?.url) return;
    try {
      const res = await fetch(data.url);
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${data.book.title}.pdf`;
      a.click();
      URL.revokeObjectURL(a.href);
      void logActivity(user?.id, "حمّل كتاب", data.book.title);
    } catch {
      toast.error("تعذّر التحميل، حاول مرة أخرى");
    }
  }


  return (
    <AppShell>
      <Button asChild variant="secondary" size="sm" className="mb-3">
        <Link to="/library">
          <ArrowRight className="size-4" /> رجوع للمكتبة
        </Link>
      </Button>

      {isLoading ? (
        <p className="text-center text-sm text-muted-foreground">جاري التحميل...</p>
      ) : !data ? (
        <p className="text-center text-sm text-muted-foreground">الكتاب غير موجود</p>
      ) : (
        <div className="space-y-3">
          <div className="rounded-2xl bg-card p-4 shadow-card">
            <h1 className="text-lg font-extrabold">{data.book.title}</h1>
            <p className="text-xs text-muted-foreground">{data.book.subject}</p>
            <Button className="mt-3 w-full" onClick={download}>
              <Download className="size-4" /> تحميل الكتاب
            </Button>
          </div>
          <iframe
            src={data.url}
            title={data.book.title}
            className="h-[75vh] w-full rounded-2xl border border-border bg-card"
          />
        </div>
      )}
    </AppShell>
  );
}
