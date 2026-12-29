import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { Segmenter, checkTakes, match, toFrame, type Hand, type Template } from "@/lib/sign-motion";

export const Route = createFileRoute("/_authenticated/sign-live")({ ssr: false, component: SignLive });

const KEY = "mansitk-sign-motion-v1";
const TAKES = 3;
const IDEAS = ["واحد","اتنين","تلاتة","السلام عليكم","صباح الخير","شكرًا","مدرسة","مدرس","كتاب","امتحان","مش فاهم","عيد تاني"];
const BONES = [0,1,1,2,2,3,3,4,0,5,5,6,6,7,7,8,5,9,9,10,10,11,11,12,9,13,13,14,14,15,15,16,13,17,0,17,17,18,18,19,19,20];
const load = (): Template[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
const speak = (s: string) => { const u = new SpeechSynthesisUtterance(s); u.lang = "ar-EG"; speechSynthesis.cancel(); speechSynthesis.speak(u); };

function SignLive() {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const templates = useRef<Template[]>(load());
  const teaching = useRef<{ word: string; takes: Template["seq"][] } | null>(null);
  const shared = useRef<Template[]>([]);
  const timer = useRef(0);
  const [sentenceMode, setSentenceMode] = useState(false);
  const modeRef = useRef(false);
  const said = useRef<string[]>([]);
  const [ms, setMs] = useState(0);
  const showLines = useRef(true);
  const [on, setOn] = useState(false);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [status, setStatus] = useState("الكاميرا مقفولة");
  const [sentence, setSentence] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [lines, setLines] = useState(true);
  const [words, setWords] = useState(() => [...new Set(templates.current.map((t) => t.word))]);
  showLines.current = lines;
  modeRef.current = sentenceMode;
  said.current = sentence;

  useEffect(() => {
    void supabase.from("sign_words").select("word, takes").eq("status", "approved").limit(300).then(({ data }) => {
      shared.current = (data ?? []).flatMap((r) => (r.takes as unknown as Template["seq"][]).map((seq) => ({ word: r.word, seq })));
    });
  }, []);

  const share = async () => {
    const text = sentence.join(" ");
    if (!text) return;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); setStatus("اتنسخ"); }
    } catch { /* المستخدم قفل المشاركة */ }
  };

  const submit = async (word: string) => {
    const takes = templates.current.filter((t) => t.word === word).map((t) => t.seq);
    const { error } = await supabase.from("sign_words").insert({ word, takes });
    setStatus(error ? "الإرسال فشل — جرّب تاني" : `«${word}» اتبعتت للمراجعة`);
  };

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(templates.current)); } catch { setStatus("مساحة التخزين مليانة"); }
    setWords([...new Set(templates.current.map((t) => t.word))]);
  };

  useEffect(() => {
    if (!on) return;
    let alive = true, busy = false, raf = 0, seen = -1;
    let stream: MediaStream | undefined;
    const worker = new Worker("/sign-worker.js");
    const seg = new Segmenter();

    const tick = async () => {
      if (!alive) return;
      raf = requestAnimationFrame(tick);
      const v = video.current!;
      // فريم واحد بس في الطريق: مفيش طابور يتراكم ويعمل تأخير
      if (busy || v.readyState < 2 || v.currentTime === seen) return;
      busy = true;
      seen = v.currentTime;
      try {
        const bitmap = await createImageBitmap(v, { resizeWidth: 320, resizeHeight: Math.round((320 * v.videoHeight) / v.videoWidth) });
        worker.postMessage({ type: "frame", bitmap, t: performance.now() }, [bitmap]);
      } catch { busy = false; }
    };

    const draw = (hands: Hand[]) => {
      const c = canvas.current!, v = video.current!;
      if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
      const g = c.getContext("2d")!;
      g.clearRect(0, 0, c.width, c.height);
      if (!showLines.current) return;
      g.strokeStyle = "#fbbf24"; g.fillStyle = "#fff"; g.lineWidth = c.width / 220; g.lineCap = "round";
      for (const { p } of hands) {
        g.beginPath();
        for (let i = 0; i < BONES.length; i += 2) {
          g.moveTo(p[BONES[i]][0] * c.width, p[BONES[i]][1] * c.height);
          g.lineTo(p[BONES[i + 1]][0] * c.width, p[BONES[i + 1]][1] * c.height);
        }
        g.stroke();
        for (const i of [4, 8, 12, 16, 20]) { g.beginPath(); g.arc(p[i][0] * c.width, p[i][1] * c.height, c.width / 110, 0, 7); g.fill(); }
      }
    };

    worker.onmessage = ({ data }) => {
      if (!alive) return;
      if (data.type === "ready") { setStatus("جاهز — اعمل الإشارة"); void tick(); return; }
      busy = false;
      if (data.t) setMs(Math.round(performance.now() - data.t));
      if (data.type === "error") { setStatus("محرك التحليل وقف: " + data.message.slice(0, 80)); return; }
      draw(data.hands);
      const seq = seg.push(toFrame(data.hands, data.W, data.H), data.t);
      if (!seq) return;
      const t = teaching.current;
      if (t) {
        t.takes.push(seq);
        if (t.takes.length < TAKES) { setStatus(`تمام ${t.takes.length}/${TAKES} — نزّل إيدك واعملها تاني`); return; }
        teaching.current = null;
        const problem = checkTakes(t.word, t.takes, [...templates.current, ...shared.current]);
        if (problem) { setStatus(problem); return; }
        templates.current = [...templates.current.filter((x) => x.word !== t.word), ...t.takes.map((q) => ({ word: t.word, seq: q }))];
        save();
        setStatus(`اتحفظت «${t.word}»`);
        return;
      }
      const word = match(seq, [...templates.current, ...shared.current]);
      if (!word) { setStatus("مش متأكد — جرّب تاني"); return; }
      setSentence((s) => [...s, word]);
      setStatus(word);
      clearTimeout(timer.current);
      if (modeRef.current) timer.current = window.setTimeout(() => speak([...said.current].join(" ")), 3000);
      else speak(word);
    };
    worker.onerror = () => setStatus("محرك التحليل ما اشتغلش على المتصفح ده");

    setStatus("بيحمّل…");
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } } })
      .then(async (s) => {
        if (!alive) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        video.current!.srcObject = s;
        await video.current!.play();
        worker.postMessage({ type: "init" });
      })
      .catch(() => setStatus("اسمح للموقع يستخدم الكاميرا"));

    return () => {
      alive = false;
      clearTimeout(timer.current);
      cancelAnimationFrame(raf);
      worker.terminate();
      stream?.getTracks().forEach((t) => t.stop());
      teaching.current = null;
      canvas.current?.getContext("2d")?.clearRect(0, 0, 9999, 9999);
      setStatus("الكاميرا مقفولة");
    };
  }, [on, facing]);

  const btn = "min-h-11 rounded-2xl px-4 text-sm font-bold";
  return (
    <AppShell>
      <div dir="rtl" className="mx-auto w-full max-w-xl space-y-3 px-3 pb-8">
        {/* الصندوق بياخد مقاس الفيديو نفسه، فالخطوط بتقع على الإيد بالظبط */}
        <div className="relative min-h-64 overflow-hidden rounded-3xl bg-black">
          <div className={facing === "user" ? "-scale-x-100" : ""}>
            <video ref={video} playsInline muted className="block h-auto w-full" />
            <canvas ref={canvas} className="pointer-events-none absolute inset-0 h-full w-full" />
          </div>
          <p role="status" className="absolute inset-x-3 bottom-3 rounded-2xl bg-black/65 p-3 text-center text-lg font-extrabold text-white">{status}</p>
        </div>

        {on && <p className="text-center text-xs text-muted-foreground">زمن التحليل: {ms} مللي</p>}
        <div className="flex gap-2">
          <button className={`${btn} flex-1 bg-primary text-primary-foreground`} onClick={() => setOn(!on)}>{on ? "اقفل" : "شغّل الكاميرا"}</button>
          <button className={`${btn} bg-card`} onClick={() => setFacing(facing === "user" ? "environment" : "user")}>اقلب</button>
          <button className={`${btn} bg-card`} onClick={() => setLines(!lines)}>{lines ? "اخفي الخطوط" : "اظهر الخطوط"}</button>
        </div>

        <div className="rounded-3xl bg-card p-4 shadow-card">
          <p className="min-h-12 text-2xl font-extrabold">{sentence.join(" ") || "الكلام هيظهر هنا"}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className={`${btn} bg-muted`} onClick={() => speak(sentence.join(" "))}>اسمعها</button>
            <button className={`${btn} bg-muted`} onClick={() => setSentence((s) => s.slice(0, -1))}>امسح كلمة</button>
            <button className={`${btn} bg-muted`} onClick={() => void share()}>شارك</button>
            <button aria-pressed={sentenceMode} className={`${btn} ${sentenceMode ? "bg-primary text-primary-foreground" : "bg-muted"}`} onClick={() => setSentenceMode(!sentenceMode)}>وضع الجملة</button>
          </div>
        </div>

        <div className="rounded-3xl bg-card p-4 shadow-card">
          <p className="mb-2 font-bold">علّمه كلمة جديدة ({TAKES} مرات)</p>
          <div className="flex gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} list="ideas" placeholder="مثلاً: عايز أشرب" className="min-h-11 min-w-0 flex-1 rounded-2xl bg-muted px-3" />
            <button
              className={`${btn} bg-primary text-primary-foreground disabled:opacity-50`}
              disabled={!on || !name.trim()}
              onClick={() => {
                const word = name.trim();
                teaching.current = { word, takes: [] };
                setName("");
                setStatus(`اعمل إشارة «${word}» ونزّل إيدك`);
              }}
            >سجّل</button>
          </div>
          <datalist id="ideas">{IDEAS.map((w) => <option key={w} value={w} />)}</datalist>
          <div className="mt-3 flex flex-wrap gap-2">
            {words.map((w) => (
              <button key={w} className="rounded-full bg-muted px-3 py-2 text-sm font-bold" onClick={() => { templates.current = templates.current.filter((t) => t.word !== w); save(); }}>{w} ✕</button>
            ))}
            {words.map((w) => (
              <button key={`send-${w}`} className="min-h-11 text-sm font-bold text-primary underline" onClick={() => void submit(w)}>ابعت «{w}» للمنصة</button>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
