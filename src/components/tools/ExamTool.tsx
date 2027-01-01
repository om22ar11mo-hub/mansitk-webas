import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, FileDown, FileUp, Loader2, RotateCcw, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportDocToPdf } from "@/lib/export-pdf";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

type Weak = { skill: string; errorType: string; why: string; drill: { q: string; answer: string } };
type Correction = {
  id?: string | null;
  subject: string;
  total: number;
  max: number;
  pct: number | null;
  summary: string;
  questions: { n: number; verdict: string; errorType: string; skill: string; why: string }[];
  weakPoints: Weak[];
};

type Drill = { q: string; answer: string; steps: string };

export function ExamTool() {
  const { user, profile } = useAuth();
  const camRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [pdfText, setPdfText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Correction | null>(null);

  // التدريب
  const [active, setActive] = useState<Weak | null>(null);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [answer, setAnswer] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [streak, setStreak] = useState(0);
  const [closedSkills, setClosedSkills] = useState<string[]>([]);
  const [drillBusy, setDrillBusy] = useState(false);

  const lang = (profile as { curriculum_lang?: string | null } | null)?.curriculum_lang || "عربي";
  const grade = profile?.grade ?? "";

  async function shrink(file: File, max = 1500, quality = 0.85): Promise<string> {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error("image-load"));
        i.src = url;
      });
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("no-ctx");
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", quality);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function extractPdfText(file: File): Promise<string> {
    try {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
      const buf = await file.arrayBuffer();
      const pdf = await pdfjs.getDocument({ data: buf }).promise;
      let full = "";
      const maxPages = Math.min(pdf.numPages, 20);
      for (let i = 1; i <= maxPages; i += 1) {
        const page = await pdf.getPage(i);
        const tc = await page.getTextContent();
        full += `\n[صفحة ${i}]:\n${tc.items.map((it: any) => it.str || "").join(" ")}\n`;
      }
      return full.trim();
    } catch {
      return "";
    }
  }

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    for (const f of files) {
      if (f.type.startsWith("image/")) {
        try {
          const small = await shrink(f);
          setImages((prev) => [...prev, small].slice(0, 4));
        } catch {
          toast.error("مش قادر أقرا الصورة دي");
        }
      } else if (f.type.includes("pdf") || f.name.toLowerCase().endsWith(".pdf")) {
        const text = await extractPdfText(f);
        if (!text) {
          toast.error("الـPDF ده صور مش نص — صوّره بالكاميرا بدل كده");
          continue;
        }
        setPdfText(text);
        toast.success("اتقرأ الـPDF — دوس صحّح");
      } else {
        toast.error("ارفع صورة أو PDF");
      }
    }
  }

  async function token() {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || "";
  }

  async function correct() {
    if (busy || (images.length === 0 && !pdfText)) return;
    setBusy(true);
    setResult(null);
    setActive(null);
    setDrill(null);
    setStreak(0);
    try {
      const t = await token();
      if (!t) return toast.error("سجّل دخول الأول");
      const res = await fetch("/api/exam-correct", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify({ images, text: pdfText, grade, lang }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        toast.error(j?.error || "تعذّر التصحيح، جرّب تاني");
        return;
      }
      const data = (await res.json()) as Correction;
      setResult(data);
      if (data.weakPoints?.length) {
        toast.success(`طلعنا ${data.weakPoints.length} نقطة ضعف — ابدأ التدريب`);
      } else {
        toast.success("مفيش أخطاء باينة في الورقة 👏");
      }
    } catch {
      toast.error("النت فاصل — جرّب تاني");
    } finally {
      setBusy(false);
    }
  }

  const nextDrill = useCallback(
    async (skill: string, errorType: string, avoid?: string) => {
      setDrillBusy(true);
      setDrill(null);
      setAnswer("");
      setRevealed(false);
      try {
        const t = await token();
        const res = await fetch("/api/exam-correct", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
          body: JSON.stringify({
            drill: { skill, errorType, subject: result?.subject, lang, avoid },
          }),
        });
        if (!res.ok) {
          toast.error("تعذّر توليد سؤال تدريب، جرّب تاني");
          return;
        }
        const j = await res.json();
        setDrill(j.drill as Drill);
      } catch {
        toast.error("النت فاصل — جرّب تاني");
      } finally {
        setDrillBusy(false);
      }
    },
    [lang, result?.subject]
  );

  async function startTraining(w: Weak) {
    setActive(w);
    setStreak(0);
    if (w.drill?.q) {
      setDrill({ q: w.drill.q, answer: w.drill.answer, steps: "" });
      setAnswer("");
      setRevealed(false);
    } else {
      await nextDrill(w.skill, w.errorType);
    }
  }

  async function markDrill(ok: boolean) {
    if (!active) return;
    const nextStreak = ok ? streak + 1 : 0;
    setStreak(nextStreak);
    if (user) {
      await supabase.from("exam_drills").insert({
        user_id: user.id,
        correction_id: result?.id ?? null,
        skill: active.skill,
        error_type: active.errorType || null,
        question: { q: drill?.q ?? "", answer: drill?.answer ?? "", student: answer.slice(0, 2000) },
        answered: true,
        correct: ok,
        answered_at: new Date().toISOString(),
      });
    }
    if (nextStreak >= 3) {
      setClosedSkills((prev) => (prev.includes(active.skill) ? prev : [...prev, active.skill]));
      toast.success(`نقطة «${active.skill}» اتقفلت ✅ (٣ صح على التوالي)`);
      setActive(null);
      setDrill(null);
      return;
    }
    await nextDrill(active.skill, active.errorType, drill?.q);
  }

  function exportResult() {

    if (!result) return;

    const weakLines = result.weakPoints.map((w) => `• ${w.skill} — ${w.errorType}: ${w.why}`);

    const qLines = result.questions.map(

      (q) => `${q.n}) ${q.verdict} — ${q.skill || ""} ${q.errorType ? `(${q.errorType})` : ""} ${q.why || ""}`,

    );

    exportDocToPdf(

      `تصحيح امتحان — ${result.subject || "بدون مادة"}`,

      [

        { heading: "النتيجة", lines: [result.max > 0 ? `${result.total} من ${result.max} (${result.pct ?? 0}%)` : "—", result.summary] },

        { heading: "نقاط الضعف", lines: weakLines.length ? weakLines : ["مفيش أخطاء باينة"] },

        { heading: "تصحيح الأسئلة", lines: qLines.length ? qLines : ["—"] },

      ],

      "تصحيح آلي لورقة الامتحان — مساعدة للتعلم ومش بديل عن تصحيح المدرس.",

    );

  }


  return (
    <>
      <div className="space-y-4">
        <div className="rounded-3xl bg-card p-5 shadow-card">
          <h1 className="flex items-center gap-2 text-xl font-extrabold">
            <Target className="size-5 text-primary" strokeWidth={2} />
            صحّح امتحانك
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            صوّر ورقة الامتحان بإجاباتك (أو ارفع PDF)، وأنا أقولك غلطت في إيه بالظبط ونوع الغلط، وأدرّبك على نفس النمط.
          </p>
          <div className="mt-3 flex gap-2">
            <Button className="min-h-11 flex-1" onClick={() => camRef.current?.click()}>
              <Camera className="size-4" /> صوّر الورقة
            </Button>
            <Button variant="outline" className="min-h-11 flex-1" onClick={() => fileRef.current?.click()}>
              <FileUp className="size-4" /> صورة أو PDF
            </Button>
          </div>
          <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} />
          <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={pick} />

          {images.length > 0 && (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {images.map((src, i) => (
                <div key={i} className="relative">
                  <img src={src} alt={`صفحة ${i + 1}`} className="h-24 w-20 rounded-xl object-cover" />
                  <button
                    type="button"
                    className="absolute -top-1 -right-1 rounded-full bg-destructive px-1.5 text-xs text-white"
                    onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          {pdfText && <p className="mt-2 text-xs text-success">اتقرأ نص الـPDF ✓</p>}

          <Button
            className="mt-3 w-full min-h-11"
            disabled={busy || (images.length === 0 && !pdfText)}
            onClick={() => void correct()}
          >
            {busy ? (
              <>
                <Loader2 className="size-4 animate-spin" /> بصحّح…
              </>
            ) : (
              "صحّح الامتحان"
            )}
          </Button>
          <p className="mt-2 text-[11px] text-muted-foreground">
            صوّر الورقة كلها في نور كويس، وكل صفحة لوحدها.
          </p>
        </div>

        {result && (
          <div className="space-y-3 rounded-3xl bg-card p-5 shadow-card">
            <div>
              <p className="text-xs text-muted-foreground">النتيجة</p>
              <p className="text-lg font-extrabold">
                {result.max > 0 ? `${result.total} من ${result.max}` : "—"}
                {result.pct != null ? ` (${result.pct}%)` : ""}
              </p>
              {result.subject && <p className="text-xs text-muted-foreground">{result.subject}</p>}
            </div>
            {result.summary && <p className="text-sm leading-relaxed">{result.summary}</p>}
            <Button variant="outline" size="sm" className="min-h-9" onClick={() => exportResult()}>
              <FileDown className="size-4" /> حفظ التحليل PDF
            </Button>

            <div>
              <p className="text-sm font-bold">🔻 نقاط ضعفك</p>
              {result.weakPoints.length === 0 ? (
                <p className="mt-1 text-xs text-muted-foreground">مفيش أخطاء باينة — تمام 👏</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {result.weakPoints.map((w, i) => (
                    <li key={i} className="rounded-2xl bg-muted/40 p-3">
                      <p className="text-sm font-bold">{w.skill}</p>
                      <p className="text-xs text-muted-foreground">
                        نوع الغلط: {w.errorType} — {w.why}
                      </p>
                      <Button
                        size="sm"
                        className="mt-2 min-h-9"
                        variant={closedSkills.includes(w.skill) ? "outline" : "default"}
                        onClick={() => void startTraining(w)}
                      >
                        {closedSkills.includes(w.skill) ? "اتقفلت ✅ — درّبني تاني" : "درّبني على النمط ده"}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {active && (
          <div className="space-y-3 rounded-3xl bg-card p-5 shadow-card">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">🏋️ تدريب: {active.skill}</p>
              <p className="text-xs text-muted-foreground">صح على التوالي: {streak}/3</p>
            </div>
            {drillBusy || !drill ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> بجهّز سؤال…
              </p>
            ) : (
              <>
                <p className="text-sm leading-relaxed">{drill.q}</p>
                <textarea
                  className="min-h-24 w-full rounded-2xl border border-border bg-background p-3 text-sm"
                  placeholder="اكتب إجابتك هنا…"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                />
                {!revealed ? (
                  <Button className="w-full min-h-11" onClick={() => setRevealed(true)}>
                    شوف الإجابة النموذجية
                  </Button>
                ) : (
                  <>
                    <div className="rounded-2xl bg-success/10 p-3 text-sm">
                      <p className="font-bold">الإجابة النموذجية</p>
                      <p className="mt-1 whitespace-pre-wrap">{drill.answer}</p>
                      {drill.steps && <p className="mt-1 text-xs text-muted-foreground">{drill.steps}</p>}
                    </div>
                    <div className="flex gap-2">
                      <Button className="min-h-11 flex-1" onClick={() => void markDrill(true)}>
                        جبتها صح ✓
                      </Button>
                      <Button variant="outline" className="min-h-11 flex-1" onClick={() => void markDrill(false)}>
                        <RotateCcw className="size-4" /> غلطت
                      </Button>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}

        <p className="px-2 pb-2 text-[11px] leading-relaxed text-muted-foreground">
          التصحيح ده مساعدة للتعلم ومش بديل عن تصحيح المدرس.
        </p>
      </div>
    </>
  );
}
