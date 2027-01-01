import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Download, ExternalLink, HardDrive, CheckCircle2, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { logActivity } from "@/lib/activity";
import { PdfViewer } from "@/components/PdfViewer";
import { countBookView, countBookDownload } from "@/lib/book-stats";
import { getPlatformFileUrl } from "@/lib/api/storage.functions";
import {
  listSavedBooks,
  deleteSavedBook,
  formatBytes,
  getSavedObjectUrl,
  getSavedBlob,
  isBookSaved,
  saveBook,
  cacheBookSilently,
} from "@/lib/offline-books";

export const Route = createFileRoute("/_authenticated/read/$bookId")({
  head: () => ({
    meta: [
      { title: "قراءة الكتاب | منصتك" },
      { name: "description", content: "اقرأ الكتاب مباشرة داخل منصتك أو حمّله على جهازك." },
      { property: "og:title", content: "قراءة الكتاب | منصتك" },
      { property: "og:description", content: "قراءة وتحميل كتب المنصة بصيغة PDF." },
    ],
  }),
  component: Reader,
});

function Reader() {
  const { bookId } = useParams({ from: "/_authenticated/read/$bookId" });
  const { user } = useAuth();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["book", bookId],
    // لينك الملف موقّع وبيخلص — بنجيبه جديد كل مرة بدل ما نستخدم نسخة قديمة
    staleTime: 0,
    // أوفلاين: مفيش فايدة من إعادة المحاولة — بنفتح النسخة المحفوظة على طول
    retry: typeof navigator !== "undefined" && navigator.onLine === false ? 0 : 2,
    networkMode: "offlineFirst",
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
        getPlatformFileUrl({ data: { key: book.file_url, expiresInSeconds: hours } }),
        getPlatformFileUrl({
          data: { key: book.file_url, expiresInSeconds: hours, downloadName: `${book.title.slice(0, 150)}.pdf` },
        }),
      ]);
      if (!view.url) throw new Error("تعذّر فتح الملف");
      return { book, url: view.url, downloadUrl: dl.url ?? view.url };
    },
  });

  useEffect(() => {
    if (data?.book && user) {
      void logActivity(user.id, "قرأ كتاب", data.book.title);
      void countBookView(data.book.id);
    }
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
    void countBookDownload(data.book.id);
  }

  // ---- نسخة على الجهاز (تفتح من غير نت) ----
  const [saved, setSaved] = useState(false);
  const [savedTitle, setSavedTitle] = useState<string | null>(null);
  const [savedSize, setSavedSize] = useState(0);
  const [offlineUrl, setOfflineUrl] = useState<string | null>(null);
  const [offlineData, setOfflineData] = useState<ArrayBuffer | null>(null);
  // حالة النت: لو إحنا أوفلاين والكتاب مش على الجهاز، منستناش الاستعلام يخلّص
  const [noNet, setNoNet] = useState(
    typeof navigator !== "undefined" ? navigator.onLine === false : false,
  );

  useEffect(() => {
    const on = () => setNoNet(!navigator.onLine);
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const viewerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  // بنفتكر آخر كتاب فتحه الطالب عشان يبقى على بعد دوسة وهو أوفلاين
  useEffect(() => {
    if (!bookId) return;
    try {
      const prev = localStorage.getItem("mansitk_last_book");
      const title = data?.book?.title ?? (prev ? (JSON.parse(prev).title ?? "") : "");
      localStorage.setItem("mansitk_last_book", JSON.stringify({ id: bookId, title }));
    } catch {
      /* التخزين مقفول */
    }
  }, [bookId, data?.book?.title]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const has = await isBookSaved(bookId);
      if (cancelled) return;
      setSaved(has);
      if (has) {
        const rows = await listSavedBooks();
        const row = rows.find((r) => r.bookId === bookId);
        if (!cancelled && row) {
          setSavedTitle(row.title);
          setSavedSize(row.size);
        }
        const url = await getSavedObjectUrl(bookId);
        if (!cancelled && url) setOfflineUrl(url);
        const blob = await getSavedBlob(bookId);
        if (!cancelled && blob) {
          const buf = await blob.arrayBuffer();
          if (!cancelled) setOfflineData(buf);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bookId]);

  // حفظ تلقائي أول ما الطالب يفتح الكتاب بالنت: بعدها بيفتح من غير نت
  // من غير ما يحتاج يدوس «حفظ للجهاز».
  useEffect(() => {
    if (!data?.url || !data?.book || !user || saved) return;
    let alive = true;
    void (async () => {
      const ok = await cacheBookSilently(data.book.id, data.book.title, data.url);
      if (!alive || !ok) return;
      // نسجّل إن الكتاب اتحمّل — عشان الأجهزة التانية تعرف إن عنده كتب محفوظة
      void countBookDownload(data.book.id);
      setSaved(true);
      setSavedSize(0);
      const blob = await getSavedBlob(bookId);
      if (alive && blob) {
        const buf = await blob.arrayBuffer();
        if (alive) setOfflineData(buf);
      }
      const url = await getSavedObjectUrl(bookId);
      if (alive && url) setOfflineUrl(url);
    })();
    return () => {
      alive = false;
    };
  }, [data?.url, data?.book, user, saved, bookId]);

  async function saveOffline() {
    if (!data) return;
    setBusy(true);
    const t = toast.loading("بننزّل الكتاب على جهازك…");
    try {
      const row = await saveBook(data.book.id, data.book.title, data.url, (loaded, total) => {
        if (total) toast.loading(`بننزّل ${Math.round((loaded / total) * 100)}%`, { id: t });
      });
      setSaved(true);
      setSavedSize(row.size);
      const url = await getSavedObjectUrl(bookId);
      if (url) setOfflineUrl(url);
      toast.success("بقى على جهازك — يفتح من غير نت", { id: t });
    } catch {
      toast.error("تعذّر حفظ الكتاب على الجهاز", { id: t });
    } finally {
      setBusy(false);
    }
  }

  // ملء الشاشة جوه التطبيق: بنكبّر عارض الكتاب نفسه بدل ما نفتح تاب جديد
  async function toggleFullscreen() {
    const el = viewerRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> }) | null;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      if (el?.requestFullscreen) await el.requestFullscreen();
      else if (el?.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      else if (data?.url) window.open(offlineUrl ?? data.url, "_blank");
    } catch {
      if (data?.url) window.open(offlineUrl ?? data.url, "_blank");
    }
  }

  async function removeOffline() {
    await deleteSavedBook(bookId);
    setSaved(false);
    setSavedSize(0);
    if (offlineUrl) URL.revokeObjectURL(offlineUrl);
    setOfflineUrl(null);
    toast.success("اتمسح من الجهاز");
  }

  return (
    <AppShell>
      <Button asChild variant="secondary" size="sm" className="mb-3">
        <Link to="/library">
          <ArrowRight className="size-4" /> رجوع للمكتبة
        </Link>
      </Button>

      {isLoading && !offlineUrl && !offlineData && !noNet ? (
        <p className="text-center text-sm text-muted-foreground">جاري التحميل...</p>
      ) : offlineUrl || offlineData ? (
        // الكتاب محفوظ على الجهاز: بنفتحه من الملف المحلي حتى لو مفيش نت
        <div className="space-y-3">
          <div className="rounded-2xl bg-card p-4 shadow-card">
            <h1 className="text-lg font-extrabold">{data?.book.title ?? savedTitle ?? "كتاب محفوظ"}</h1>
            <p className="text-xs text-success">محفوظ على جهازك — يفتح من غير إنترنت</p>
            <div className="mt-3 flex gap-2">
              <Button variant="secondary" onClick={() => void toggleFullscreen()}>
                <ExternalLink className="size-4" /> {isFullscreen ? "خروج" : "ملء الشاشة"}
              </Button>
              <Button variant="ghost" onClick={() => void removeOffline()} disabled={busy}>
                <Trash2 className="size-4" /> مسح من الجهاز
              </Button>
            </div>
          </div>
          <div
            ref={viewerRef}
            className={isFullscreen ? "h-screen w-screen overflow-auto bg-background p-2" : undefined}
          >
            {isFullscreen && (
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="fixed left-3 top-3 z-50 rounded-full bg-primary px-3 py-2 text-xs font-bold text-primary-foreground shadow-card"
              >
                ✕ خروج من ملء الشاشة
              </button>
            )}
            <PdfViewer url={offlineUrl ?? undefined} data={offlineData} />
          </div>
        </div>
      ) : error || (noNet && !offlineUrl && !offlineData) ? (
        <div className="mx-auto max-w-md rounded-2xl bg-card p-5 text-center shadow-card">
          <p className="text-sm font-bold text-destructive">تعذّر فتح الكتاب</p>
          <p className="mt-2 text-xs text-muted-foreground">
            {noNet
              ? "إنت من غير نت والكتاب ده مش متخزّن على جهازك. افتحه مرة واحدة وإنت متصل — هيتحفظ لوحده ويبقى يفتح من غير نت بعد كده."
              : "حاول مرة تانية — ولو الكتاب محفوظ على جهازك هيفتح من صفحة «اللي حمّلته»."}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
          >
            جرّب تاني
          </button>
          <a href="/offline" className="mt-2 inline-flex text-xs font-bold text-muted-foreground underline">
            اللي حمّلته
          </a>
        </div>
      ) : !data ? (
        <p className="text-center text-sm text-muted-foreground">الكتاب غير موجود</p>
      ) : (
        <div className="space-y-3">
          <div className="rounded-2xl bg-card p-4 shadow-card">
            <h1 className="text-lg font-extrabold">{data.book.title}</h1>
            <p className="text-xs text-muted-foreground">{data.book.subject}</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Button onClick={download}>
                <Download className="size-4" /> تحميل
              </Button>
              {saved ? (
                <Button variant="ghost" onClick={() => void removeOffline()} disabled={busy}>
                  <Trash2 className="size-4" /> مسح من الجهاز
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => void saveOffline()} disabled={busy}>
                  <HardDrive className="size-4" /> حفظ للجهاز
                </Button>
              )}
              <Button variant="secondary" onClick={() => void toggleFullscreen()}>
                <ExternalLink className="size-4" />
                {isFullscreen ? "خروج" : "ملء الشاشة"}
              </Button>
            </div>
            {saved && (
              <p className="mt-2 flex items-center gap-1 text-[11px] font-bold text-success">
                <CheckCircle2 className="size-3.5" /> محفوظ على جهازك
                {savedSize ? ` · ${formatBytes(savedSize)}` : ""} — يفتح من غير إنترنت
              </p>
            )}
            <p className="mt-2 text-[11px] text-muted-foreground">
              الكتاب بيتعرض هنا جوه المنصة، ولو حبيت تقرأه بملء الشاشة أو تحمّله استخدم الأزرار فوق.
            </p>
          </div>

          <div
            ref={viewerRef}
            className={
              isFullscreen
                ? "h-screen w-screen overflow-auto bg-background p-2"
                : undefined
            }
          >
            {isFullscreen && (
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="fixed left-3 top-3 z-50 rounded-full bg-primary px-3 py-2 text-xs font-bold text-primary-foreground shadow-card"
              >
                ✕ خروج من ملء الشاشة
              </button>
            )}
            <PdfViewer url={data?.url} data={offlineData} />
          </div>
        </div>
      )}
    </AppShell>
  );
}
