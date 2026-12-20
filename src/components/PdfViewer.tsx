import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import * as pdfjs from "pdfjs-dist";

// الـworker بيتحمّل من عندنا مش من CDN، عشان القارئ يشتغل من غير نت.
// الاستيراد هنا ثابت (مش dynamic) عشان مكتبة pdf.js تتحمّل مع كود القارئ
// وتتخزّن في الكاش معاه — مش أول ما الطالب يفتح الكتاب.
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

/**
 * عارض PDF داخل المنصة باستخدام pdf.js.
 * الصفحات بتتجهّز عند الوصول ليها فقط (Lazy) عشان الكتب الكبيرة تفتح بسرعة.
 */
export function PdfViewer({ url, data, maxPages }: { url?: string; data?: ArrayBuffer | Uint8Array | null; maxPages?: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [progress, setProgress] = useState(0);
  const [pages, setPages] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;
    container.innerHTML = "";
    setStatus("loading");
    setProgress(0);

    let observer: IntersectionObserver | null = null;

    (async () => {
      try {

        // لو الملف متخزّن على الجهاز بنقراه من الذاكرة — كده بيفتح من غير نت
        const task = data
          ? pdfjs.getDocument({ data: data as Uint8Array })
          : pdfjs.getDocument({
              url: url as string,
              disableAutoFetch: true,
              disableStream: false,
              rangeChunkSize: 1 << 18,
            });
        task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
          if (total) setProgress(Math.round((loaded / total) * 100));
        };
        const pdf = await task.promise;
        if (cancelled) return;
        setPages(maxPages ? Math.min(maxPages, pdf.numPages) : pdf.numPages);
        setStatus("ready");

        const width = container.clientWidth || 360;
        const first = await pdf.getPage(1);
        const base = first.getViewport({ scale: 1 });
        const ratio = base.height / base.width;

        const renderPage = async (slot: HTMLDivElement, num: number) => {
          if (cancelled || slot.dataset["done"]) return;
          slot.dataset["done"] = "1";
          const page = await pdf.getPage(num);
          const v1 = page.getViewport({ scale: 1 });
          const scale = Math.min((width / v1.width) * (window.devicePixelRatio || 1), 2.5);
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.style.width = "100%";
          canvas.style.height = "auto";
          canvas.className = "rounded-xl bg-white";
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
          page.cleanup();
          if (cancelled) return;
          slot.innerHTML = "";
          slot.style.aspectRatio = "";
          slot.appendChild(canvas);
        };

        observer = new IntersectionObserver(
          (entries) => {
            for (const e of entries) {
              if (!e.isIntersecting) continue;
              const slot = e.target as HTMLDivElement;
              observer?.unobserve(slot);
              void renderPage(slot, Number(slot.dataset["page"]));
            }
          },
          { rootMargin: "1200px 0px" },
        );

        const shown = maxPages ? Math.min(maxPages, pdf.numPages) : pdf.numPages;
        for (let i = 1; i <= shown; i++) {
          const slot = document.createElement("div");
          slot.dataset["page"] = String(i);
          slot.className =
            "mb-3 flex items-center justify-center rounded-xl border border-border bg-muted/40 text-xs text-muted-foreground";
          slot.style.aspectRatio = `1 / ${ratio.toFixed(3)}`;
          slot.textContent = `صفحة ${i}`;
          container.appendChild(slot);
          observer.observe(slot);
        }
      } catch (err) {
        console.warn("pdf view failed", err);
        if (!cancelled) {
          setErrorText(err instanceof Error ? `${err.name}: ${err.message}` : String(err));
          setStatus("error");
        }
      }
    })();

    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [url, data]);

  return (
    <div className="rounded-2xl bg-card p-2 shadow-card">
      {status === "loading" && (
        <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> جاري تجهيز الكتاب... {progress || 0}%
        </p>
      )}
      {status === "error" && (
        <div className="py-8 text-center">
          <p className="text-sm text-destructive">
            تعذّر عرض الكتاب — جرّب زر «تحميل» أو «فتح بملء الشاشة».
          </p>
          {errorText && <p className="mt-1 text-[10px] text-muted-foreground">{errorText}</p>}
        </div>
      )}
      {status === "ready" && (
        <p className="mb-2 text-center text-[11px] text-muted-foreground">
          الكتاب {pages} صفحة — اسحب لأسفل للقراءة
        </p>
      )}
      <div ref={containerRef} />
    </div>
  );
}
