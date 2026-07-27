import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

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
  const { user, profile } = useAuth();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    supabase
      .from("chat_messages")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(200)
      .then(({ data }) => setMessages((data as Msg[]) ?? []));

    const channel = supabase
      .channel("public-chat")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_messages" },
        (payload) => setMessages((m) => [...m, payload.new as Msg]),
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
    setText("");
    const { error } = await supabase.from("chat_messages").insert({
      user_id: user.id,
      name: profile?.name ?? "طالب",
      text: value,
    });
    if (error) toast.error("تعذّر إرسال الرسالة");
  }

  return (
    <AppShell>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-extrabold">💬 غرفة الدردشة العامة</h2>
        <span className="rounded-full bg-success/20 px-3 py-1 text-xs font-bold text-success">
          متصل ✓
        </span>
      </div>

      <div className="min-h-[55vh] space-y-2 rounded-2xl bg-card p-3 shadow-card">
        {messages.length === 0 && (
          <p className="py-16 text-center text-sm text-muted-foreground">لا توجد رسائل بعد</p>
        )}
        {messages.map((m) => {
          const mine = m.user_id === user?.id;
          return (
            <div key={m.id} className={mine ? "flex justify-start" : "flex justify-end"}>
              <div
                className={`max-w-[80%] rounded-2xl px-3 py-2 ${
                  mine ? "bg-primary text-primary-foreground" : "bg-surface-2 text-foreground"
                }`}
              >
                {!mine && <p className="text-[11px] font-bold opacity-70">{m.name}</p>}
                <p className="text-sm leading-relaxed">{m.text}</p>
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
