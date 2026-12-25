import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, FileDown, ImagePlus, Leaf, Loader2, Trash2 } from "lucide-react";
import { exportDocToPdf } from "@/lib/export-pdf";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

type Issue = { name: string; sign: string; fix: string };
type Analysis = {
  id?: string | null;
  notPlant: boolean;
  confidence: number;
  species: string;
  speciesEn: string;
  healthy: boolean;
  issues: Issue[];
  care: { water: string; fertilizer: string; light: string; air: string };
  summary: string;
  needInfo?: string[];
  likelyCause?: string;
  action?: string;
  followUp?: string;
};

type SavedRow = {
  id: string;
  created_at: string;
  species: string | null;
  healthy: boolean | null;
  summary: string | null;
  payload: Analysis | null;
};

export function PlantTool() {
  const { user } = useAuth();
  const camRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  // وصف بالكلام لو الصورة مش متاحة أو مش واضحة
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Analysis | null>(null);
  const [history, setHistory] = useState<SavedRow[]>([]);
  const [openRow, setOpenRow] = useState<SavedRow | null>(null);
  // إجابات الطالب على الأسئلة اللي التحليل طلبها
  const [answers, setAnswers] = useState("");

  const loadHistory = useCallback(async () => {
    const { data } = await supabase
      .from("plant_analyses")
      .select("id, created_at, species, healthy, summary, payload")
      .order("created_at", { ascending: false })
      .limit(20);
    setHistory(((data as SavedRow[] | null) ?? []).filter(Boolean));
  }, []);

  useEffect(() => {
    if (user) void loadHistory();
  }, [user, loadHistory]);

  // تصغير الصورة على الجهاز: أسرع في الرفع وأرخص في التحليل
  async function shrink(file: File, max = 1400, quality = 0.85): Promise<string> {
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

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("دي مش صورة — جرّب تاني");
      return;
    }
    try {
      setPreview(await shrink(file));
      setResult(null);
      setOpenRow(null);
    } catch {
      toast.error("مش قادر أقرا الصورة — جرّب صورة تانية");
    }
  }

  async function analyze(extra?: string) {
    const fullNote = [note.trim(), (extra || "").trim()].filter(Boolean).join(". ");
    if ((!preview && !fullNote) || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) {
        toast.error("سجّل دخول الأول");
        return;
      }
      const res = await fetch("/api/plant-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ image: preview ?? "", note: fullNote }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        toast.error(j?.error || "تعذّر التحليل، جرّب تاني");
        return;
      }
      const data = (await res.json()) as Analysis;
      setResult(data);
      if (extra) setNote(fullNote);
      setAnswers("");
      if (data.id) void loadHistory();
    } catch {
      toast.error("النت فاصل أو التحليل وقع — جرّب تاني");
    } finally {
      setBusy(false);
    }
  }

  async function removeRow(id: string) {
    const { error } = await supabase.from("plant_analyses").delete().eq("id", id);
    if (error) {
      toast.error("تعذّر الحذف");
      return;
    }
    setOpenRow(null);
    void loadHistory();
    toast.success("اتمسح من ملفاتك");
  }

  function exportPdf(a: Analysis) {
    const sections = [
      { heading: "النبتة", lines: [`النوع: ${a.species || "غير محدد"}${a.speciesEn ? ` (${a.speciesEn})` : ""}`, `الحالة: ${a.healthy ? "سليمة" : "محتاجة متابعة"}`] },
      { heading: "التشخيص", lines: [a.likelyCause || a.summary || "—"] },
      ...(a.issues?.length ? [{ heading: "الأعراض والأسباب", lines: a.issues.flatMap((it) => [`• ${it.name}${it.sign ? ` — اللي باين: ${it.sign}` : ""}`, it.fix ? `  العلاج: ${it.fix}` : ""]) }] : []),
      { heading: "خطوات العلاج", lines: [a.action || "—"] },
      { heading: "المتابعة", lines: [a.followUp || "—"] },
      { heading: "العناية", lines: [`الري: ${a.care?.water || "—"}`, `السماد: ${a.care?.fertilizer || "—"}`, `الضوء: ${a.care?.light || "—"}`, `التهوية: ${a.care?.air || "—"}`] },
    ];
    exportDocToPdf(`تحليل نبتة${a.species ? ` — ${a.species}` : ""}`, sections, "منصتك — تحليل نبتة");
  }

  const shown = openRow?.payload ?? result;

  return (
    <>
      <div className="space-y-4">
        <div className="rounded-3xl bg-card p-5 shadow-card">
          <h1 className="flex items-center gap-2 text-xl font-extrabold">
            <Leaf className="size-5 text-success" /> مساعد النبات
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            صوّر نبتة أو مكان فيه زرع، وأنا أقولك نوعها، فيها إيه، ومحتاجة إيه — بالعربي المصري.
          </p>

          <div className="mt-3 flex gap-2">
            <Button className="min-h-11 flex-1" onClick={() => camRef.current?.click()}>
              <Camera className="size-4" /> صوّر النبتة
            </Button>
            <Button variant="outline" className="min-h-11 flex-1" onClick={() => fileRef.current?.click()}>
              <ImagePlus className="size-4" /> من الصور
            </Button>
          </div>
          <input
            ref={camRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={pick}
          />
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pick} />

          <div className="mt-3">
            <p className="mb-1 text-xs font-bold text-muted-foreground">
              أو اكتب وصف النبتة لو مش قادر تصوّرها (الورق، الطول، الأعراض اللي شايفها)
            </p>
            <textarea
              className="min-h-20 w-full rounded-2xl border border-border bg-background p-3 text-sm"
              placeholder="مثال: نبتة في أصيص، ورقها بيصفر من تحت والساق طويلة ورفيعة، وحاططها جنب الشباك"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            {!preview && (
              <Button
                className="mt-2 w-full min-h-11"
                disabled={busy || !note.trim()}
                onClick={() => void analyze()}
              >
                {busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> بجهّز التحليل…
                  </>
                ) : (
                  "حلّل من الوصف"
                )}
              </Button>
            )}
          </div>

          {preview && (
            <div className="mt-3 space-y-2">
              <img src={preview} alt="الصورة اللي هتتحلل" className="max-h-72 w-full rounded-2xl object-cover" />
              <Button className="w-full min-h-11" disabled={busy} onClick={() => void analyze()}>
                {busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> بحلّل الصورة…
                  </>
                ) : (
                  "حلّل النبتة"
                )}
              </Button>
              <p className="text-[11px] text-muted-foreground">
                صوّر النبتة في نور كويس وهي قريبة، ولو مش عارف تصوّرها اكتب وصفها تحت.
              </p>
            </div>
          )}
        </div>

        {shown && (
          <div className="space-y-3 rounded-3xl bg-card p-5 shadow-card">
            {shown.notPlant ? (
              <p className="text-sm font-bold text-destructive">🚫 {shown.summary || "الصورة دي مش نبتة."}</p>
            ) : (
              <>
                <div>
                  <p className="text-xs text-muted-foreground">النوع</p>
                  <p className="text-lg font-extrabold">
                    🌿 {shown.species || "مش متأكد من النوع"}
                    {shown.speciesEn ? <span className="text-sm font-normal text-muted-foreground"> ({shown.speciesEn})</span> : null}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    ثقة التحليل: {Math.round((shown.confidence || 0) * 100)}%
                    {shown.confidence < 0.4 ? " — صوّرها تاني من قريب وفي نور أفضل" : ""}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-muted-foreground">الحالة</p>
                  <p className="text-sm font-bold">
                    {shown.healthy ? "✅ سليمة، مفيش حاجة باينة عليها" : "⚠️ فيها حاجة محتاجة متابعة"}
                  </p>
                  {shown.issues?.length > 0 && (
                    <ul className="mt-2 space-y-2">
                      {shown.issues.map((it, i) => (
                        <li key={i} className="rounded-2xl bg-muted/40 p-3 text-sm">
                          <p className="font-bold">{it.name}</p>
                          {it.sign && <p className="text-xs text-muted-foreground">اللي باين: {it.sign}</p>}
                          {it.fix && <p className="mt-1 text-xs">العلاج: {it.fix}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <p className="text-xs text-muted-foreground">محتاجة إيه</p>
                  <ul className="mt-1 space-y-1 text-sm">
                    <li>💧 الري: {shown.care?.water || "—"}</li>
                    <li>🌾 السماد: {shown.care?.fertilizer || "—"}</li>
                    <li>☀️ الضوء: {shown.care?.light || "—"}</li>
                    <li>🌬️ التهوية: {shown.care?.air || "—"}</li>
                  </ul>
                </div>

                {(shown.likelyCause || shown.action || shown.followUp) && (
                  <div className="space-y-2 rounded-2xl bg-muted/40 p-3 text-sm">
                    {shown.likelyCause && (
                      <p><span className="font-bold">السبب الأرجح: </span>{shown.likelyCause}</p>
                    )}
                    {shown.action && (
                      <p><span className="font-bold">اعمل إيه النهارده: </span>{shown.action}</p>
                    )}
                    {shown.followUp && (
                      <p><span className="font-bold">المتابعة: </span>{shown.followUp}</p>
                    )}
                  </div>
                )}

                {shown.summary && <p className="text-sm leading-relaxed">{shown.summary}</p>}

                {(shown.needInfo?.length ?? 0) > 0 && (
                  <div className="rounded-2xl border border-border bg-background p-3">
                    <p className="text-sm font-bold">محتاج أعرف حاجة صغيرة عشان أظبط العلاج:</p>
                    <ul className="mt-1 space-y-1 text-sm">
                      {shown.needInfo!.map((q, i) => (
                        <li key={i}>• {q}</li>
                      ))}
                    </ul>
                    <textarea
                      className="mt-2 min-h-16 w-full rounded-2xl border border-border bg-background p-3 text-sm"
                      placeholder="اكتب إجابتك هنا"
                      value={answers}
                      onChange={(e) => setAnswers(e.target.value)}
                    />
                    <Button
                      className="mt-2 w-full min-h-10"
                      disabled={busy || !answers.trim()}
                      onClick={() => void analyze(answers)}
                    >
                      {busy ? <><Loader2 className="size-4 animate-spin" /> بظبّط التحليل…</> : "كمّل التحليل"}
                    </Button>
                  </div>
                )}

                <Button variant="outline" className="min-h-10 w-full" onClick={() => exportPdf(shown)}>
                  <FileDown className="size-4" /> نزّل التحليل PDF
                </Button>

                {openRow && (
                  <Button variant="outline" size="sm" className="min-h-9" onClick={() => void removeRow(openRow.id)}>
                    <Trash2 className="size-3.5" /> امسح من ملفاتي
                  </Button>
                )}
              </>
            )}
          </div>
        )}

        <div className="rounded-3xl bg-card p-5 shadow-card">
          <p className="text-sm font-bold">🗂️ ملفاتي — تحليلات النبات</p>
          {history.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">لسه مفيش تحليلات محفوظة.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {history.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    className="w-full rounded-2xl bg-muted/40 p-3 text-right text-sm"
                    onClick={() => {
                      setOpenRow(h);
                      setResult(null);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    <span className="font-bold">🌿 {h.species || "نبتة"}</span>
                    <span className="mr-2 text-xs text-muted-foreground">
                      {new Date(h.created_at).toLocaleDateString("ar-EG")}
                    </span>
                    {h.summary && <span className="mt-1 block text-xs text-muted-foreground line-clamp-2">{h.summary}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="px-2 pb-2 text-[11px] leading-relaxed text-muted-foreground">
          النصايح دي إرشاد عام ومش بديل عن رأي مهندس زراعي.
        </p>
      </div>
    </>
  );
}
