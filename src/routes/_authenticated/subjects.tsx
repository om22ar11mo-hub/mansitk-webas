// دردشة المواد: الصفحة بتبدأ فاضية، والطالب بيضيف مادة زي ما بيضيف صاحب،
// وبعدين يشرح فيها بالمايك أو بالكتابة والمساعد يسمعه ويصحح.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Keyboard, Mic, Plus, Send, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell } from "@/components/AppShell";
import { askSubject } from "@/lib/subject-chat.functions";

export const Route = createFileRoute("/_authenticated/subjects")({
  head: () => ({
    meta: [
      { title: "دردشة المواد | منصتك" },
      { name: "description", content: "أضف موادك واشرح للمساعد اللي فهمته، وهو يصحح ويشرح." },
    ],
  }),
  component: SubjectsPage,
});

const MATE = "الزميل";

type Chat = { subject: string; created_at: string };
type Msg = {
  id: string;
  subject: string;
  role: string;
  text: string;
  created_at: string;
  audio_path?: string | null;
};

/** تحويل صوت المتصفح لـ WAV 16k مونو عشان الموديل يقراه من غير مشاكل صيغ. */
async function toWavBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(buf);
  await ctx.close();
  const rate = 16000;
  const src = decoded.getChannelData(0);
  const ratio = decoded.sampleRate / rate;
  const length = Math.floor(src.length / ratio);
  const pcm = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const s = Math.max(-1, Math.min(1, src[Math.floor(i * ratio)]));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const write = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  const bytes = new Uint8Array(44 + pcm.byteLength);
  bytes.set(new Uint8Array(header), 0);
  bytes.set(new Uint8Array(pcm.buffer), 44);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function SubjectsPage() {
  const { user, profile } = useAuth();
  const [chats, setChats] = useState<Chat[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [catalog, setCatalog] = useState<string[]>([]);
  const [pick, setPick] = useState("");
  const [recording, setRecording] = useState(false);
  const [showText, setShowText] = useState(false);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const callAsk = useServerFn(askSubject);

  const grade = (profile as { grade?: string | null } | null)?.grade ?? "";

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const { data } = await supabase
        .from("subject_chats")
        .select("subject, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true });
      setChats((data as Chat[]) ?? []);
    })();
  }, [user]);

  useEffect(() => {
    if (!user || !open) return;
    void (async () => {
      const { data } = await supabase
        .from("subject_chat_messages")
        .select("id, subject, role, text, created_at, audio_path")
        .eq("user_id", user.id)
        .eq("subject", open)
        .order("created_at", { ascending: true })
        .limit(200);
      setMessages((data as Msg[]) ?? []);
    })();
  }, [user, open]);

  useEffect(() => {
    // بننزل لآخر الصفحة بنفسنا، عشان آخر رسالة تفضل فوق شريط الكتابة والشريط السفلي
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  // روابط مؤقتة لتسجيلات الطالب عشان يقدر يسمع نفسه
  useEffect(() => {
    const paths = messages.map((m) => m.audio_path).filter((p): p is string => Boolean(p));
    const missing = paths.filter((path) => !audioUrls[path]);
    if (!missing.length) return;
    void (async () => {
      const next: Record<string, string> = {};
      for (const path of missing) {
        const { data } = await supabase.storage.from("voice-notes").createSignedUrl(path, 3600);
        if (data?.signedUrl) next[path] = data.signedUrl;
      }
      if (Object.keys(next).length) setAudioUrls((prev) => ({ ...prev, ...next }));
    })();
  }, [messages, audioUrls]);

  async function loadCatalog() {
    setAdding(true);
    if (catalog.length) return;
    const { data } = await supabase.from("subjects").select("name").order("name");
    const names = ((data as { name: string }[]) ?? []).map((s) => s.name);
    setCatalog(names);
  }

  async function addSubject(subject: string) {
    if (!user || !subject.trim()) return;
    const name = subject.trim();
    if (chats.some((c) => c.subject === name)) {
      toast.error("المادة دي مضافة عندك");
      return;
    }
    const { error } = await supabase.from("subject_chats").insert({ user_id: user.id, subject: name } as never);
    if (error) {
      toast.error("تعذّر إضافة المادة");
      return;
    }
    setChats((c) => [...c, { subject: name, created_at: new Date().toISOString() }]);
    setPick("");
    setAdding(false);
    setOpen(name);
    toast.success(`ضفت مادة ${name} ✅`);
  }

  async function removeSubject(subject: string) {
    if (!user) return;
    await supabase.from("subject_chats").delete().eq("user_id", user.id).eq("subject", subject);
    await supabase.from("subject_chat_messages").delete().eq("user_id", user.id).eq("subject", subject);
    setChats((c) => c.filter((x) => x.subject !== subject));
    if (open === subject) setOpen(null);
  }

  async function send(payload: {
    text?: string;
    audioBase64?: string;
    audioMime?: string;
    audioPath?: string;
    ask?: boolean;
  }) {
    if (!user || !open || busy) return;
    const label = payload.text?.trim() || (payload.audioBase64 ? "🎙️ شرح بالصوت" : payload.ask ? "اسألني سؤال" : "");
    if (!label) return;
    setBusy(true);
    const optimistic: Msg = {
      id: `tmp-${Date.now()}`,
      subject: open,
      role: "user",
      text: label,
      created_at: new Date().toISOString(),
      audio_path: payload.audioPath ?? null,
    };
    setMessages((m) => [...m, optimistic]);
    setText("");
    try {
      const res = await callAsk({
        data: {
          subject: open,
          text: payload.text?.trim() ?? "",
          ...(payload.audioBase64 ? { audioBase64: payload.audioBase64, audioMime: payload.audioMime } : {}),
          ...(payload.audioPath ? { audioPath: payload.audioPath } : {}),
          ...(payload.ask ? { ask: true } : {}),
        },
      });
      if (res.warning) {
        setMessages((m) => [
          ...m,
          {
            id: `w-${Date.now()}`,
            subject: open,
            role: "warning",
            text: res.warning as string,
            created_at: new Date().toISOString(),
          },
        ]);
      } else if (res.note) {
        toast.message(res.note);
      } else if (res.unavailable) {
        setMessages((m) => [
          ...m,
          {
            id: `sys-${Date.now()}`,
            subject: open,
            role: "assistant",
            text: "جرّب تاني بعد شوية.",
            created_at: new Date().toISOString(),
          },
        ]);
      } else if (res.reply) {
        setMessages((m) => [
          ...m,
          { id: `a-${Date.now()}`, subject: open, role: "assistant", text: res.reply as string, created_at: new Date().toISOString() },
        ]);
      } else {
        toast.error("المساعد ماردّش، جرّب تاني");
      }
    } catch (err) {
      console.warn(err);
      toast.error("تعذّر إرسال الشرح");
    }
    setBusy(false);
  }

  async function startRecording() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunks.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data);
      };
      rec.onstop = async () => {
        setRecording(false);
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 1200) {
          toast.error("التسجيل قصير جدًا");
          return;
        }
        try {
          const b64 = await toWavBase64(blob);
          // بنخزّن التسجيل نفسه كمان عشان الطالب يسمعه تاني
          let audioPath: string | undefined;
          try {
            const ext = (blob.type || "audio/webm").includes("wav") ? "wav" : "webm";
            const path = `${user?.id}/${Date.now()}.${ext}`;
            const up = await supabase.storage
              .from("voice-notes")
              .upload(path, blob, { contentType: blob.type || "audio/webm", upsert: false });
            if (!up.error) audioPath = path;
          } catch {
            /* لو التخزين وقع، الشرح يتبعت عادي من غير تسجيل */
          }
          await send({ audioBase64: b64, audioMime: "audio/wav", audioPath });
        } catch {
          toast.error("تعذّر تجهيز الصوت");
        }
      };
      recorder.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      toast.error("محتاج إذن المايك من المتصفح");
    }
  }

  // لو الطالب ذكر مادة تانية مش مضافة، بنعرضله زرار إضافتها
  const otherSubject = useMemo(() => {
    const t = text.trim();
    if (!t || catalog.length === 0) return null;
    const hit = catalog.find(
      (name) => name.length > 2 && t.includes(name) && !chats.some((c) => c.subject === name),
    );
    return hit ?? null;
  }, [text, catalog, chats]);

  if (open) {
    return (
      <AppShell>
        <div className="mx-auto max-w-3xl px-4 py-4 md:max-w-4xl">
          <div className="mb-3 flex items-center justify-between">
            <button type="button" onClick={() => setOpen(null)} className="text-sm font-bold text-primary">
              ‹ كل المواد
            </button>
            <h1 className="text-base font-extrabold">{open}</h1>
            <span className="w-16" />
          </div>
          <div className="space-y-2.5 rounded-3xl bg-[#f3ece0] p-3 shadow-card">
            {messages.length === 0 && (
              <p className="py-10 text-center text-sm text-muted-foreground">
                ابدأ باللي فهمته.
              </p>
            )}
            {messages.map((m) => {
              // المساعد بيرد [[مادة: اسم]] لو السؤال تبع مادة تانية → زرار إضافتها وفتحها
              const other = m.role === "assistant" ? m.text.match(/\[\[مادة:\s*(.+?)\]\]/)?.[1] : undefined;
              if (other) {
                const added = chats.some((c) => c.subject === other);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => (added ? setOpen(other) : void addSubject(other))}
                    className="mx-auto flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground"
                  >
                    <Plus className="size-4" /> السؤال ده تبع {other} — {added ? "افتح الشات" : "ضيفها وافتحها"}
                  </button>
                );
              }
              if (m.role === "warning") {
                return (
                  <p key={m.id} className="mx-auto rounded-2xl bg-destructive/10 px-3 py-2 text-center text-[12px] font-bold text-destructive">
                    {m.text}
                  </p>
                );
              }
              const mine = m.role === "user";
              return (
                <div key={m.id} className={`flex items-end gap-2 ${mine ? "justify-start" : "justify-end"}`}>
                  {!mine && (
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#e8ddc9] text-[10px] font-bold text-[#1d5557]">
                      م
                    </span>
                  )}
                  <div
                    className={
                      mine
                        ? "max-w-[80%] rounded-2xl rounded-bl-md bg-primary px-3.5 py-2 text-[13.5px] leading-relaxed text-primary-foreground shadow-[0_1px_2px_rgba(0,0,0,.08)]"
                        : "max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-white px-3.5 py-2 text-[13.5px] leading-relaxed text-[#2a2018] shadow-[0_1px_2px_rgba(0,0,0,.08)]"
                    }
                  >
                    {m.audio_path && audioUrls[m.audio_path] ? (
                      <audio controls src={audioUrls[m.audio_path]} className="mt-1 w-56 max-w-full" />
                    ) : null}
                    {m.text}
                    <span className={`mt-1 block text-[9.5px] ${mine ? "text-primary-foreground/70" : "text-[#8b7a68]"}`}>
                      {new Date(m.created_at).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                </div>
              );
            })}
            <div ref={endRef} className="h-2" />
          </div>

          {otherSubject && (
            <button
              type="button"
              onClick={() => void addSubject(otherSubject)}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-primary/40 bg-primary/5 px-3 py-2 text-xs font-bold text-primary"
            >
              <Plus className="size-4" /> إضافة مادة {otherSubject}
            </button>
          )}

          <div className="sticky bottom-20 mt-3 rounded-3xl bg-card p-2 shadow-card">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void startRecording()}
                aria-label="اشرح بالمايك"
                className={`flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-extrabold ${
                  recording ? "animate-pulse bg-destructive text-white" : "bg-primary text-primary-foreground"
                }`}
              >
                <Mic className="size-6" />
                {recording ? "دوس توقف" : busy ? "لحظة…" : "اتكلم وأنا أسمعك"}
              </button>
              <button
                type="button"
                onClick={() => setShowText((v) => !v)}
                aria-label="اكتب بدل الكلام"
                className={`flex size-12 shrink-0 items-center justify-center rounded-2xl border ${
                  showText ? "border-primary text-primary" : "border-border text-muted-foreground"
                }`}
              >
                <Keyboard className="size-5" />
              </button>
            </div>
            {showText && (
              <div className="mt-2 flex items-end gap-2">
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onFocus={() => void loadCatalog()}
                  rows={1}
                  autoFocus
                  placeholder="اكتب اللي فهمته…"
                  className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
                <button
                  type="button"
                  disabled={busy || !text.trim()}
                  onClick={() => void send({ text })}
                  aria-label="إرسال"
                  className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-50"
                >
                  <Send className="size-5" />
                </button>
              </div>
            )}
          </div>
          {recording && <p className="mt-2 text-center text-xs text-destructive">بتسجل… دوس المايك تاني عشان توقف</p>}
          <div className="h-40" aria-hidden />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl px-4 py-5 md:max-w-4xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-extrabold">دردشة المواد</h1>
            <p className="text-xs text-muted-foreground">
              {grade ? `${grade} · ` : ""}موادك هنا.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void loadCatalog();
              setAdding(true);
            }}
            className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
          >
            <Plus className="size-4" /> أضف مادة
          </button>
        </div>

        {chats.length === 0 ? (
          <div className="rounded-3xl bg-card p-8 text-center shadow-card">
            <p className="text-4xl">📚</p>
            <p className="mt-3 text-sm font-bold">ضيف أول مادة</p>
          </div>
        ) : (
          <div className="space-y-2">
            {chats.map((c) => (
              <div key={c.subject} className="flex items-center gap-2 rounded-2xl bg-card p-3 shadow-card">
                <button type="button" onClick={() => setOpen(c.subject)} className="flex flex-1 items-center gap-3 text-start">
                  <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-lg">📘</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold">{c.subject}</span>
                    <span className="block text-[11px] text-muted-foreground">اشرح وأنا أسمعك</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void removeSubject(c.subject)}
                  aria-label={`حذف ${c.subject}`}
                  className="rounded-full p-2 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <p className="mt-6 text-center text-[11px] text-muted-foreground">
          عايز تسأل في مادة تانية؟ ضيفها من «أضف مادة» وكمّل سؤالك جواها.{" "}
          <Link to="/chat" className="text-primary">
            الدردشة العامة
          </Link>
        </p>
      </div>

      {adding && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-background/80 p-4 backdrop-blur-sm sm:items-center">
          <div className="max-h-[85vh] w-full max-w-sm space-y-3 overflow-y-auto rounded-3xl bg-card p-4 shadow-card">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">أضف مادة</h2>
              <button type="button" onClick={() => setAdding(false)} aria-label="إغلاق" className="p-1">
                <X className="size-5" />
              </button>
            </div>
            <input
              value={pick}
              onChange={(e) => setPick(e.target.value)}
              placeholder="دوّر على المادة"
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
            />
            <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto">
              {catalog
                .filter((n) => !pick.trim() || n.includes(pick.trim()))
                .slice(0, 60)
                .map((n) => {
                  const added = chats.some((c) => c.subject === n);
                  return (
                    <button
                      key={n}
                      type="button"
                      disabled={added}
                      onClick={() => void addSubject(n)}
                      className="rounded-xl border border-border px-2 py-2 text-xs font-bold disabled:opacity-40"
                    >
                      {n}
                    </button>
                  );
                })}
            </div>
            {pick.trim() && !catalog.includes(pick.trim()) && (
              <button
                type="button"
                onClick={() => void addSubject(pick)}
                className="w-full rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground"
              >
                ضيف «{pick.trim()}» زي ما هو
              </button>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
