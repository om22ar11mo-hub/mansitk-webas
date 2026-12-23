// مترجم لغة الإشارة: كاميرا الطالب → نص عربي، مع نطق صوتي.
// الصور مش بتتخزن خالص — كل كادر بيتحلل وبيتبعت للموديل وبس.
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Camera, CameraOff, Copy, Eraser, Loader2, Volume2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/sign")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "مترجم لغة الإشارة | منصتك" },
      { name: "description", content: "حوّل إشارات إيدك قدام الكاميرا لنص عربي مسموع — للطلاب الصم وضعاف السمع." },
      { property: "og:title", content: "مترجم لغة الإشارة | منصتك" },
      { property: "og:description", content: "كاميرا + ذكاء اصطناعي يحوّل لغة الإشارة العربية لنص ونطق." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SignPage,
});

type Detection = { text: string; confidence: number; note: string; at: number };

function SignPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef(false);
  const [camOn, setCamOn] = useState(false);
  const [mode, setMode] = useState<"letters" | "words">("letters");
  const [auto, setAuto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [log, setLog] = useState<Detection[]>([]);
  const [alt, setAlt] = useState<string[]>([]);

  useEffect(() => () => stopCam(), []);

  useEffect(() => {
    if (!auto || !camOn) return;
    const id = setInterval(() => void capture(true), 2600);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, camOn, mode, text]);

  async function startCam() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCamOn(true);
    } catch (e) {
      toast.error("مش قادر أفتح الكاميرا — اسمح للموقع بالكاميرا من إعدادات المتصفح");
    }
  }

  function stopCam() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamOn(false);
    setAuto(false);
  }

  function grab(): string | null {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return null;
    const canvas = document.createElement("canvas");
    const w = 512;
    const h = Math.round((v.videoHeight / v.videoWidth) * w) || 384;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(v, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.8);
  }

  async function capture(silent = false) {
    if (busyRef.current) return;
    const image = grab();
    if (!image) {
      if (!silent) toast.error("شغّل الكاميرا الأول");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session?.session?.access_token;
      const res = await fetch("/api/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ image, mode, history: text.slice(-120) }),
      });
      const verdict = (await res.json().catch(() => null)) as
        | { detected?: boolean; text?: string; confidence?: number; note?: string; alternatives?: string[]; error?: string }
        | null;
      if (!res.ok || !verdict) {
        if (!silent) toast.error(verdict?.error || "التحليل مش متاح دلوقتي");
        return;
      }
      if (!verdict.detected || !verdict.text?.trim()) {
        if (!silent) toast.message("مش شايف إشارة واضحة — قرّب إيدك للكاميرا وخلّي النور أحسن");
        return;
      }
      const conf = Math.round(verdict.confidence || 0);
      const piece = verdict.text.trim();
      setAlt(Array.isArray((verdict as any).alternatives) ? ((verdict as any).alternatives as string[]) : []);
      setLog((prev) => [{ text: piece, confidence: conf, note: verdict.note || "", at: Date.now() }, ...prev].slice(0, 12));
      setText((prev) => {
        if (mode === "letters") return (prev + piece).slice(-400);
        return (prev ? prev + " " : "") + piece;
      });
    } catch {
      if (!silent) toast.error("تعذّر الاتصال بالتحليل");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function speak() {
    if (!text.trim()) return toast.error("مفيش نص يتقال");
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ar-EG";
      u.rate = 0.9;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch {
      toast.error("المتصفح ده مش بيدعم النطق");
    }
  }

  async function copy() {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("اتنسخ");
    } catch {
      toast.error("تعذّر النسخ");
    }
  }

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-2xl px-4 pb-8">
        <div className="mb-3 rounded-2xl bg-card p-4 shadow-card">
          <p className="font-extrabold">🤟 مترجم لغة الإشارة</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            شغّل الكاميرا، ورّي إيدك، ودوس «ترجم». الحرف أو الكلمة هتظهر نص عربي — وتقدر تسمعه بصوت.
            الصور مش بتتخزن ومحدش بيشوفها غيرك.
          </p>
        </div>

        <div className="mb-3 flex gap-2">
          <Button
            onClick={() => (camOn ? stopCam() : void startCam())}
            className="min-h-11 flex-1"
            variant={camOn ? "destructive" : "default"}
          >
            {camOn ? <CameraOff className="size-4" /> : <Camera className="size-4" />}
            {camOn ? "اقفل الكاميرا" : "شغّل الكاميرا"}
          </Button>
          <Button onClick={() => void capture(false)} disabled={!camOn || busy} className="min-h-11 flex-1">
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            ترجم دلوقتي
          </Button>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
          <div className="flex overflow-hidden rounded-full border border-border">
            <button
              type="button"
              onClick={() => setMode("letters")}
              className={`px-3 py-1.5 font-bold ${mode === "letters" ? "bg-primary text-primary-foreground" : "bg-card"}`}
            >
              حرف حرف
            </button>
            <button
              type="button"
              onClick={() => setMode("words")}
              className={`px-3 py-1.5 font-bold ${mode === "words" ? "bg-primary text-primary-foreground" : "bg-card"}`}
            >
              كلمة كاملة
            </button>
          </div>
          <label className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5">
            <input type="checkbox" checked={auto} disabled={!camOn} onChange={(e) => setAuto(e.target.checked)} />
            <span className="font-bold">ترجمة تلقائية كل ثانيتين</span>
          </label>
        </div>

        <div className="relative mb-3 overflow-hidden rounded-2xl bg-black">
          <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full scale-x-[-1] object-cover" />
          {!camOn && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-xs text-white/80">
              <Camera className="size-8" />
              <p>الكاميرا مقفولة</p>
            </div>
          )}
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40">
              <Loader2 className="size-8 animate-spin text-white" />
            </div>
          )}
        </div>

        <div className="mb-2 rounded-2xl bg-card p-3 shadow-card">
          <p className="mb-1 text-xs font-bold text-muted-foreground">النص المترجم</p>
          <div dir="rtl" className="min-h-24 whitespace-pre-wrap break-words rounded-xl bg-muted/40 p-3 text-lg font-bold leading-relaxed">
            {text || <span className="text-sm font-normal text-muted-foreground">لسه مفيش نص…</span>}
          </div>
          {alt.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">مش الحرف الصح؟</span>
              {alt.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setText((prev) => (mode === "letters" ? prev + a : (prev ? prev + " " : "") + a))}
                  className="rounded-full border border-border px-2.5 py-1 font-bold"
                >
                  {a}
                </button>
              ))}
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={speak} className="min-h-9">
              <Volume2 className="size-4" /> اسمعه
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void copy()} className="min-h-9">
              <Copy className="size-4" /> انسخ
            </Button>
            <Button size="sm" variant="outline" onClick={() => { setText(""); setAlt([]); }} className="min-h-9">
              <Eraser className="size-4" /> امسح
            </Button>
          </div>
        </div>

        {log.length > 0 && (
          <div className="rounded-2xl bg-card p-3 text-xs shadow-card">
            <p className="mb-1 font-bold text-muted-foreground">آخر اللي اتقرأ</p>
            <ul className="space-y-1">
              {log.map((d) => (
                <li key={d.at} className="flex items-center justify-between gap-2 border-b border-border/40 pb-1 last:border-0">
                  <span className="font-bold">{d.text}</span>
                  <span className={d.confidence >= 60 ? "text-green-600" : "text-amber-600"}>ثقة {d.confidence}%</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
          ملاحظة: لغة الإشارة المصرية ليها لهجات وإشارات كتير؛ لو الترجمة طلعت غلط قرّب إيدك، حسّن النور،
          أو استخدم وضع «كلمة كاملة» بدل الحرف.
        </p>
      </div>
    </AppShell>
  );
}
