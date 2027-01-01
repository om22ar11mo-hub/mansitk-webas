import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import * as pdfjs from "pdfjs-dist";

// الـworker بيتحمّل من عندنا مش من CDN، عشان القارئ يشتغل من غير نت.
// الاستيراد هنا ثابت (مش dynamic) عشان مكتبة pdf.js تتحمّل مع كود القارئ
// وتتخزّن في الكاش معاه — مش أول ما الطالب يفتح الكتاب.
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

// دقة الرسم: ٣× عرض الصفحة على الشاشة (حوالي ٢١٦ dpi) بدل ٢× (١٤٤ dpi).
// لو المستخدم عمل زوم (بينش) بنعيد الرسم بدقة أعلى عشان البكسلات تفضل واضحة
// بدل ما المتصفح يكبّر بكسلات قديمة.
const BASE_RATIO = 3;
const MAX_RATIO = 4.5;
// سقف لبكسلات الصفحة الواحدة — الأجهزة الضعيفة بتفشل في الرسم لو زاد.
const MAX_CANVAS_PIXELS = 9_000_000;

function currentRatio() {
  const zoom = window.visualViewport?.scale ?? 1;
  return Math.min(BASE_RATIO * Math.max(1, Math.min(zoom, 1.5)), MAX_RATIO);
}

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
    let resizer: ResizeObserver | null = null;
    let timer: number | undefined;
    let ratio = currentRatio();
    let lastWidth = container.clientWidth;
    let schedule: () => void = () => {};

    (async () => {
      try {

        // لو الملف متخزّن على الجهاز بنقراه من الذاكرة — كده بيفتح من غير نت
        if (url) {
          const u = url;
          console.log("PDF_URL_LEN " + u.length + " " + u);
          fetch(u, { headers: { Range: "bytes=0-1023" } })
            .then((r) => console.log("PDF_PROBE_OK " + r.status + " " + (r.headers.get("content-range") || "")))
            .catch((e) => console.log("PDF_PROBE_FAIL " + String((e as Error)?.message || e)));
        }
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

        const first = await pdf.getPage(1);
        const base = first.getViewport({ scale: 1 });
        const aspect = base.height / base.width;

        // بنرندر صفحة واحدة في المرة: على الموبايل لو أطلقنا كذا صفحة مع بعض
        // الذاكرة بتتملي والرندر بيفشل من غير ما حد يعرف، فتظهر صفحات فاضية.
        let queue: Promise<void> = Promise.resolve();

        const renderPage = async (slot: HTMLDivElement, num: number) => {
          if (cancelled) return;
          const target = ratio;
          const tryOnce = async (cap: number) => {
            const page = await pdf.getPage(num);
            const v1 = page.getViewport({ scale: 1 });
            const width = container.clientWidth || 360;
            let scale = (width / v1.width) * Math.min(target, cap);
            const pixels = v1.width * scale * v1.height * scale;
            if (pixels > MAX_CANVAS_PIXELS) scale *= Math.sqrt(MAX_CANVAS_PIXELS / pixels);
            const viewport = page.getViewport({ scale });
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            canvas.style.width = "100%";
            canvas.style.height = "auto";
            canvas.className = "rounded-xl bg-white";
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("no canvas context");
            await page.render({ canvas, canvasContext: ctx, viewport }).promise;
            page.cleanup();
            return canvas;
          };

          let canvas: HTMLCanvasElement | null = null;
          for (let attempt = 0; attempt < 2 && !canvas && !cancelled; attempt++) {
            try {
              // المحاولة التانية بدقة أقل، عشان الأجهزة الضعيفة تنجح
              canvas = await tryOnce(attempt === 0 ? target : 1.25);
            } catch (err) {
              console.warn("pdf page failed", num, attempt, err);
              if (attempt === 1) {
                slot.innerHTML = "";
                slot.style.aspectRatio = "";
                slot.className =
                  "mb-3 flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-6 text-xs text-muted-foreground";
                const msg = document.createElement("span");
                msg.textContent = `تعذّر عرض صفحة ${num} — جرّب تاني`;
                const retry = document.createElement("button");
                retry.type = "button";
                retry.textContent = "إعادة المحاولة";
                retry.className = "rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-primary-foreground";
                retry.onclick = () => {
                  slot.dataset["done"] = "";
                  slot.dataset["ratio"] = "";
                  slot.className =
                    "mb-3 flex items-center justify-center rounded-xl border border-border bg-muted/40 text-xs text-muted-foreground";
                  slot.style.aspectRatio = `1 / ${aspect.toFixed(3)}`;
                  slot.textContent = `صفحة ${num}`;
                  queue = queue.then(() => renderPage(slot, num));
                };
                slot.appendChild(msg);
                slot.appendChild(retry);
                slot.dataset["done"] = "1";
              }
            }
          }
          if (cancelled || !canvas) return;
          slot.innerHTML = "";
          slot.style.aspectRatio = "";
          slot.appendChild(canvas);
          slot.dataset["done"] = "1";
          slot.dataset["ratio"] = target.toFixed(2);
        };

        observer = new IntersectionObserver(
          (entries) => {
            for (const e of entries) {
              if (!e.isIntersecting) continue;
              const slot = e.target as HTMLDivElement;
              observer?.unobserve(slot);
              if (slot.dataset["done"]) continue;
              // بنصطف الرندر بدل ما نشغّل كله مع بعض
              queue = queue.then(() => renderPage(slot, Number(slot.dataset["page"])));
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
          slot.style.aspectRatio = `1 / ${aspect.toFixed(3)}`;
          slot.textContent = `صفحة ${i}`;
          container.appendChild(slot);
          observer.observe(slot);
        }

        // إعادة الرسم لما تتغير دقة الشاشة: عرض الكونتينر، زوم المتصفح، أو لف الموبايل.
        // من غيرها المتصفح بيكبّر بكسلات قديمة بدل ما الصفحة تبان أوضح.
        const rerender = () => {
          if (cancelled) return;
          const next = currentRatio();
          const widthChanged = Math.abs(container.clientWidth - lastWidth) >= 4;
          const ratioChanged = Math.abs(next - ratio) >= 0.01;
          lastWidth = container.clientWidth;
          if (!widthChanged && !ratioChanged) return;
          ratio = next;
          const key = next.toFixed(2);
          for (const slot of Array.from(container.querySelectorAll<HTMLDivElement>("[data-page]"))) {
            if (!slot.dataset["ratio"] || slot.dataset["ratio"] === key) continue;
            slot.dataset["done"] = "";
            observer?.observe(slot);
          }
        };
        schedule = () => {
          window.clearTimeout(timer);
          timer = window.setTimeout(rerender, 220);
        };
        resizer = new ResizeObserver(schedule);
        resizer.observe(container);
        window.addEventListener("resize", schedule);
        window.addEventListener("orientationchange", schedule);
        window.visualViewport?.addEventListener("resize", schedule);
      } catch (err) {
        console.warn("pdf view failed", err);
        if (!cancelled) {
          // تشخيص مؤقت: بنطبع تفاصيل الفشل عشان نعرف السبب الحقيقي
          console.error(
            "PDF_OPEN_FAIL " +
              JSON.stringify({
                name: err instanceof Error ? err.name : typeof err,
                message: err instanceof Error ? err.message : String(err),
                hasData: !!data,
                dataLen: data ? (data as ArrayBuffer).byteLength : null,
                url: url ? url.slice(0, 100) : null,
              }),
          );
          setErrorText(err instanceof Error ? `${err.name}: ${err.message}` : String(err));
          setStatus("error");
        }
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      observer?.disconnect();
      resizer?.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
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
