import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

/**
 * عارض PDF داخل المنصة باستخدام pdf.js — يشتغل على الموبايل والكمبيوتر
 * ويعرض الصفحات تدريجياً عشان الكتب الكبيرة.
 */
export function PdfViewer({ url }: { url: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [progress, setProgress] = useState(0);
  const [pages, setPages] = useState(0);
  const [rendered, setRendered] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;
    container.innerHTML = "";
    setStatus("loading");
    setProgress(0);
    setRendered(0);

    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

        const task = pdfjs.getDocument({ url, disableAutoFetch: true, disableStream: false });
        task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
          if (total) setProgress(Math.round((loaded / total) * 100));
        };
        const pdf = await task.promise;
        if (cancelled) return;
        setPages(pdf.numPages);
        setStatus("ready");

        const width = container.clientWidth || 360;
        for (let i = 1; i <= pdf.numPages; i++) {
          if (cancelled) return;
          const page = await pdf.getPage(i);
          const base = page.getViewport({ scale: 1 });
          const scale = Math.min((width / base.width) * (window.devicePixelRatio || 1), 3);
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.style.width = "100%";
          canvas.style.height = "auto";
          canvas.className = "mb-3 rounded-xl border border-border bg-white";
          container.appendChild(canvas);
          const ctx = canvas.getContext("2d");
          if (!ctx) continue;
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
          page.cleanup();
          if (!cancelled) setRendered(i);
        }
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [url]);

  return (
    <div className="rounded-2xl bg-card p-2 shadow-card">
      {status === "loading" && (
        <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> جاري تجهيز الكتاب... {progress || 0}%
        </p>
      )}
      {status === "error" && (
        <p className="py-8 text-center text-sm text-destructive">
          تعذّر عرض الكتاب — جرّب زر «تحميل» أو «فتح بملء الشاشة».
        </p>
      )}
      {status === "ready" && (
        <p className="mb-2 text-center text-[11px] text-muted-foreground">
          صفحة {rendered} من {pages}
        </p>
      )}
      <div ref={containerRef} />
    </div>
  );
}
