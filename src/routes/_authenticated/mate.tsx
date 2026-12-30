// الزميل: صاحب افتراضي بيراجع مع الطالب. الطالب بيشرح له، ولو وقف يقول «مش فاهم»
// والزميل يقول «طب أنا هقولك اللي أنا فهمته» ويشرح — حوار متبادل مش مساعد بيجاوب.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Mic, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell } from "@/components/AppShell";
import { askSubject } from "@/lib/subject-chat.functions";
import { toWavBase64 } from "@/lib/audio-wav";

export const Route = createFileRoute("/_authenticated/mate")({
  head: () => ({
    meta: [{ title: "الزميل | منصتك" }, { name: "description", content: "زميلك في المراجعة — اشرح له وهو هيحاول معاك." }],
  }),
  component: MatePage,
});

const MATE = "الزميل";
type Msg = { id: string; role: string; text: string; created_at: string };

function MatePage() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const callAsk = useServerFn(askSubject);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const { data } = await supabase
        .from("subject_chat_messages")
        .select("id, role, text, created_at")
        .eq("user_id", user.id)
        .eq("subject", MATE)
        .order("created_at", { ascending: true })
        .limit(200);
      setMessages((data as Msg[]) ?? []);
    })();
  }, [user]);

  useEffect(() => {
    // بننزل لآخر الصفحة بنفسنا، عشان آخر رسالة تفضل فوق شريط الكتابة والشريط السفلي
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  async function send(payload: { text?: string; audioBase64?: string; audioMime?: string; ask?: boolean }) {
    if (!user || busy) return;
    const label = payload.text?.trim() || (payload.audioBase64 ? "🎙️ شرح بالصوت" : payload.ask ? "اسألني إنت" : "");
    if (!label) return;
    setBusy(true);
    setMessages((m) => [
      ...m,
      { id: `tmp-${Date.now()}`, role: "user", text: label, created_at: new Date().toISOString() },
    ]);
    setText("");
    try {
      const res = await callAsk({
        data: {
          subject: MATE,
          text: payload.text?.trim() ?? "",
          ...(payload.audioBase64 ? { audioBase64: payload.audioBase64, audioMime: payload.audioMime } : {}),
          ...(payload.ask ? { ask: true } : {}),
        },
      });
      if (res.warning) {
        setMessages((m) => [...m, { id: `w-${Date.now()}`, role: "warning", text: res.warning as string, created_at: new Date().toISOString() }]);
      } else if (res.note) {
        toast.message(res.note);
      } else if (res.unavailable) {
        setMessages((m) => [
          ...m,
          {
            id: `sys-${Date.now()}`,
            role: "assistant",
            text: "جرّب تاني بعد شوية.",
            created_at: new Date().toISOString(),
          },
        ]);
      } else if (res.reply) {
        setMessages((m) => [...m, { id: `a-${Date.now()}`, role: "assistant", text: res.reply as string, created_at: new Date().toISOString() }]);
      } else {
        toast.error("الزميل ماردّش، جرّب تاني");
      }
    } catch {
      toast.error("تعذّر الإرسال");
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
          await send({ audioBase64: await toWavBase64(blob), audioMime: "audio/wav" });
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

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl px-1 pb-2 md:max-w-4xl">
        <div className="mb-3 flex items-center gap-3 rounded-2xl bg-[#1d5557] p-3 text-white">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#fbf4e8] text-lg">🙋</span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-extrabold">الزميل</p>
            <p className="text-[11px] text-white/85">زميلك في المراجعة.</p>
          </div>
          <Link to="/subjects" className="shrink-0 rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-bold">
            شات المواد
          </Link>
        </div>

        <div className="space-y-2.5 rounded-3xl bg-[#f3ece0] p-3 shadow-card">
          {messages.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              ابدأ باللي فهمته.
            </p>
          )}
          {messages.map((m) => {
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
                {!mine && <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#e8ddc9] text-[13px]">🙋</span>}
                <div
                  className={
                    mine
                      ? "max-w-[80%] rounded-2xl rounded-bl-md bg-primary px-3.5 py-2 text-[13.5px] leading-relaxed text-primary-foreground shadow-[0_1px_2px_rgba(0,0,0,.08)]"
                      : "max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-white px-3.5 py-2 text-[13.5px] leading-relaxed text-[#2a2018] shadow-[0_1px_2px_rgba(0,0,0,.08)]"
                  }
                >
                  {m.text}
                  <span className={`mt-1 block text-[9.5px] ${mine ? "text-primary-foreground/70" : "text-[#8b7a68]"}`}>
                    {new Date(m.created_at).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
              </div>
            );
          })}
          {busy && <p className="text-center text-[11px] text-muted-foreground">الزميل بيكتب…</p>}
          <div ref={endRef} className="h-2" />
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void send({ text: "مش فاهم" })}
            className="rounded-full bg-white px-3 py-1.5 text-[11.5px] font-bold text-[#a63d22] shadow-card disabled:opacity-50"
          >
            مش فاهم 😅
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void send({ ask: true })}
            className="rounded-full bg-white px-3 py-1.5 text-[11.5px] font-bold text-[#1d5557] shadow-card disabled:opacity-50"
          >
            اسألني إنت
          </button>
        </div>

        <div className="sticky bottom-20 mt-3 flex items-end gap-2 rounded-3xl bg-card p-2 shadow-card">
          <button
            type="button"
            onClick={() => void startRecording()}
            aria-label="اشرح بالمايك"
            className={`flex size-11 shrink-0 items-center justify-center rounded-full ${
              recording ? "animate-pulse bg-destructive text-white" : "bg-muted text-foreground"
            }`}
          >
            <Mic className="size-5" />
          </button>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={1}
            placeholder="قوله اللي فهمته…"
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
        <div className="h-40" aria-hidden />
      </div>
    </AppShell>
  );
}
