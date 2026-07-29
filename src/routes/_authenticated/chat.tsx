import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Send, Trash2, Ban } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { clearChat } from "@/lib/admin.functions";
import { logActivity } from "@/lib/activity";

export const Route = createFileRoute("/_authenticated/chat")({
  head: () => ({
    meta: [
      { title: "غرفة الدردشة | ابدأ للتعلم" },
      { name: "description", content: "غرفة دردشة عامة لطلاب منصة ابدأ للتعلم للنقاش والمساعدة." },
      { property: "og:title", content: "غرفة الدردشة | ابدأ للتعلم" },
      { property: "og:description", content: "تحدث مع زملائك في الغرفة العامة." },
    ],
  }),
  component: Chat,
});

interface Msg {
  id: string;
  user_id: string;
  name: string;
  text: string;
  created_at: string;
}

function Chat() {
  const { user, profile, isAdmin } = useAuth();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [words, setWords] = useState<string[]>([]);
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const callClearChat = useServerFn(clearChat);

  useEffect(() => {
    supabase
      .from("chat_messages")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(200)
      .then(({ data }) => setMessages((data as Msg[]) ?? []));

    supabase
      .from("banned_words")
      .select("word")
      .then(({ data }) => setWords((data ?? []).map((w) => w.word.toLowerCase())));

    const channel = supabase
      .channel("public-chat")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_messages" },
        (payload) => setMessages((m) => [...m, payload.new as Msg]),
      )
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "chat_messages" }, (p) =>
        setMessages((m) => m.filter((x) => x.id !== (p.old as Msg).id)),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value || !user) return;

    const lower = value.toLowerCase();
    const hit = words.find((w) => w && lower.includes(w));
    if (hit) {
      toast.error("رسالتك تحتوي على كلمة غير لائقة — التزم بالأدب من فضلك");
      await logActivity(user.id, "محاولة إرسال كلمة ممنوعة", hit);
      return;
    }

    setText("");
    const { error } = await supabase.from("chat_messages").insert({
      user_id: user.id,
      name: profile?.name ?? "طالب",
      text: value,
    });
    if (error) toast.error("تعذّر إرسال الرسالة");
  }

  async function deleteMsg(id: string) {
    const { error } = await supabase.from("chat_messages").delete().eq("id", id);
    if (error) return toast.error("تعذّر حذف الرسالة");
    setMessages((m) => m.filter((x) => x.id !== id));
  }

  async function banUser(m: Msg) {
    if (!confirm(`تعليق حساب ${m.name}؟`)) return;
    const { error } = await supabase.from("profiles").update({ banned: true }).eq("id", m.user_id);
    if (error) return toast.error("تعذّر تعليق الحساب");
    await logActivity(user?.id, "تعليق حساب من الدردشة", m.name);
    toast.success("تم تعليق الحساب");
  }

  return (
    <AppShell>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-extrabold">💬 غرفة الدردشة العامة</h2>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <Button
              size="sm"
              variant="destructive"
              onClick={async () => {
                if (!confirm("مسح كل رسائل الدردشة؟")) return;
                try {
                  await callClearChat({ data: undefined });
                  setMessages([]);
                  await logActivity(user?.id, "مسح الدردشة");
                  toast.success("تم مسح الشات");
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "تعذّر المسح");
                }
              }}
            >
              <Trash2 className="ml-1 size-4" /> مسح الشات
            </Button>
          )}
          <span className="rounded-full bg-success/20 px-3 py-1 text-xs font-bold text-success">
            متصل ✓
          </span>
        </div>
      </div>

      <div className="min-h-[55vh] space-y-2 rounded-2xl bg-card p-3 shadow-card">
        {messages.length === 0 && (
          <p className="py-16 text-center text-sm text-muted-foreground">لا توجد رسائل بعد</p>
        )}
        {messages.map((m) => {
          const mine = m.user_id === user?.id;
          return (
            <div key={m.id} className={mine ? "flex justify-start" : "flex justify-end"}>
              <div className="flex max-w-[85%] items-end gap-1">
                {isAdmin && !mine && (
                  <div className="flex flex-col gap-1">
                    <button
                      aria-label="حذف الرسالة"
                      onClick={() => deleteMsg(m.id)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </button>
                    <button
                      aria-label="تعليق الحساب"
                      onClick={() => banUser(m)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Ban className="size-4" />
                    </button>
                  </div>
                )}
                <div
                  className={`rounded-2xl px-3 py-2 ${
                    mine ? "bg-primary text-primary-foreground" : "bg-surface-2 text-foreground"
                  }`}
                >
                  {!mine && <p className="text-[11px] font-bold opacity-70">{m.name}</p>}
                  <p className="text-sm leading-relaxed">{m.text}</p>
                </div>
                {mine && (
                  <button
                    aria-label="حذف الرسالة"
                    onClick={() => deleteMsg(m.id)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <form onSubmit={send} className="mt-3 flex gap-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب رسالتك..." />
        <Button type="submit" size="icon" aria-label="إرسال">
          <Send className="size-4" />
        </Button>
      </form>
    </AppShell>
  );
}
