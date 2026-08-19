import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Download, ExternalLink } from "lucide-react";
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
  const [embedFailed, setEmbedFailed] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["book", bookId],
    staleTime: 30 * 60 * 1000,
    queryFn: async () => {
      const { data: book, error: bookErr } = await supabase
        .from("books")
        .select("*")
        .eq("id", bookId)
        .maybeSingle();
      if (bookErr) throw bookErr;
      if (!book) return null;

      const hours = 60 * 60 * 12;
      const [view, dl] = await Promise.all([
        supabase.storage.from("books").createSignedUrl(book.file_url, hours),
        supabase.storage
          .from("books")
          .createSignedUrl(book.file_url, hours, { download: `${book.title}.pdf` }),
      ]);
      if (!view.data?.signedUrl) throw new Error("تعذّر فتح الملف");
      return {
        book,
        url: view.data.signedUrl,
        downloadUrl: dl.data?.signedUrl ?? view.data.signedUrl,
      };
    },
  });

  useEffect(() => {
    if (data?.book && user) void logActivity(user.id, "قرأ كتاب", data.book.title);
  }, [data?.book, user]);

  function download() {
    if (!data?.downloadUrl) {
      toast.error("تعذّر تجهيز رابط التحميل");
      return;
    }
    // رابط مباشر (بدون تحميل الملف في الذاكرة) عشان يشتغل مع الكتب الكبيرة
    const a = document.createElement("a");
    a.href = data.downloadUrl;
    a.rel = "noreferrer";
    a.click();
    void logActivity(user?.id, "حمّل كتاب", data.book.title);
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
      ) : error ? (
        <p className="text-center text-sm text-destructive">تعذّر فتح الكتاب، حاول مرة أخرى</p>
      ) : !data ? (
        <p className="text-center text-sm text-muted-foreground">الكتاب غير موجود</p>
      ) : (
        <div className="space-y-3">
          <div className="rounded-2xl bg-card p-4 shadow-card">
            <h1 className="text-lg font-extrabold">{data.book.title}</h1>
            <p className="text-xs text-muted-foreground">{data.book.subject}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button onClick={download}>
                <Download className="size-4" /> تحميل
              </Button>
              <Button variant="secondary" asChild>
                <a href={data.url} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-4" /> فتح بملء الشاشة
                </a>
              </Button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              لو الكتاب كبير الحجم، فتحه بملء الشاشة أسرع وأخف على الجهاز.
            </p>
          </div>

          {embedFailed ? (
            <div className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              متصفحك مش بيعرض ملفات PDF جوه الصفحة — استخدم زر «فتح بملء الشاشة» أو «تحميل».
            </div>
          ) : (
            <object
              data={data.url}
              type="application/pdf"
              className="h-[75vh] w-full rounded-2xl border border-border bg-card"
              onError={() => setEmbedFailed(true)}
            >
              <iframe
                src={data.url}
                title={data.book.title}
                className="h-[75vh] w-full rounded-2xl border border-border bg-card"
              />
            </object>
          )}
        </div>
      )}
    </AppShell>
  );
}
