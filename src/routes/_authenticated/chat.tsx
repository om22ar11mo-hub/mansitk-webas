import { createFileRoute, Link } from "@tanstack/react-router";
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
      { title: "غرفة الدردشة | منصتك" },
      { name: "description", content: "غرفة دردشة عامة لطلاب منصتك للنقاش والمساعدة." },
      { property: "og:title", content: "غرفة الدردشة | منصتك" },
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
  const [text, setText] = useState("");
  // ---- رياكشنز ----
  const EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
  const [reactions, setReactions] = useState<{ message_id: string; user_id: string; emoji: string }[]>([]);
  const [barFor, setBarFor] = useState<string | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const callClearChat = useServerFn(clearChat);

  // تحميل الرياكشنز + التحديث اللحظي
  useEffect(() => {
    supabase
      .from("chat_reactions")
      .select("message_id, user_id, emoji")
      .limit(2000)
      .then(({ data }) => setReactions((data as typeof reactions) ?? []));

    const ch = supabase
      .channel(`chat-reactions-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chat_reactions" },
        () => {
          void supabase
            .from("chat_reactions")
            .select("message_id, user_id, emoji")
            .limit(2000)
            .then(({ data }) => setReactions((data as typeof reactions) ?? []));
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, []);

  async function toggleReaction(messageId: string, emoji: string) {
    if (!user) return;
    const mine = reactions.find((r) => r.message_id === messageId && r.user_id === user.id);
    if (mine && mine.emoji === emoji) {
      setReactions((rs) => rs.filter((r) => !(r.message_id === messageId && r.user_id === user.id)));
      const { error } = await supabase
        .from("chat_reactions")
        .delete()
        .eq("message_id", messageId)
        .eq("user_id", user.id);
      if (error) toast.error("تعذّر إلغاء الرياكشن");
      return;
    }
    setReactions((rs) => [
      ...rs.filter((r) => !(r.message_id === messageId && r.user_id === user.id)),
      { message_id: messageId, user_id: user.id, emoji },
    ]);
    const { error } = await supabase
      .from("chat_reactions")
      .upsert({ message_id: messageId, user_id: user.id, emoji }, { onConflict: "message_id,user_id" });
    if (error) toast.error("تعذّر تسجيل الرياكشن");
  }

  function reactionChips(messageId: string) {
    const rows = reactions.filter((r) => r.message_id === messageId);
    if (rows.length === 0) return null;
    const byEmoji = new Map<string, { count: number; mine: boolean }>();
    for (const r of rows) {
      const cur = byEmoji.get(r.emoji) ?? { count: 0, mine: false };
      cur.count += 1;
      if (user && r.user_id === user.id) cur.mine = true;
      byEmoji.set(r.emoji, cur);
    }
    return (
      <div className="mt-1 flex flex-wrap gap-1">
        {[...byEmoji.entries()].map(([emoji, info]) => (
          <button
            key={emoji}
            type="button"
            onClick={() => void toggleReaction(messageId, emoji)}
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
              info.mine ? "bg-primary/25 text-primary" : "bg-surface-2 text-muted-foreground"
            }`}
          >
            {emoji} {info.count}
          </button>
        ))}
      </div>
    );
  }

  function openBar(messageId: string) {
    setBarFor((cur) => (cur === messageId ? null : messageId));
  }

  useEffect(() => {
    if (!barFor) return;
    const close = () => setBarFor(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [barFor]);

  useEffect(() => {
    supabase
      .from("chat_messages")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(200)
      .then(({ data }) => setMessages((data as Msg[]) ?? []));

    const channel = supabase
      .channel(`public-chat-${Math.random().toString(36).slice(2)}`)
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

    setText("");

    // كاشف التنمر: الرسالة بتتفحص قبل ما تتنشر
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session?.session?.access_token;
      if (token) {
        const res = await fetch("/api/moderate", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ text: value, context: "chat" }),
        });
        const verdict = await res.json();
        if (verdict && verdict.allowed === false) {
          toast.error(verdict.message || "الرسالة دي فيها إساءة فممنعتش");
          if (verdict.reason) toast.message(`السبب: ${verdict.reason}`);
          await logActivity(user.id, verdict.banned ? "حظر بعد تكرار الإساءة" : "محاولة إساءة في الشات", value.slice(0, 120));
          if (!verdict.banned) setText(value);
          return;
        }
      }
    } catch {
      // لو الفحص وقع، منمنعش الشات
    }

    const { error } = await supabase.from("chat_messages").insert({
      user_id: user.id,
      name: profile?.name ?? "طالب",
      text: value,
    });
    if (error) {
      if (error.message.includes("BANNED_WORD")) {
        toast.error("رسالتك تحتوي على كلمة غير لائقة — التزم بالأدب من فضلك");
        await logActivity(user.id, "محاولة إرسال كلمة ممنوعة");
        setText(value);
      } else {
        toast.error("تعذّر إرسال الرسالة");
      }
    }
  }

  async function deleteMsg(id: string) {
    const { error } = await supabase.from("chat_messages").delete().eq("id", id);
    if (error) return toast.error("تعذّر حذف الرسالة");
    setMessages((m) => m.filter((x) => x.id !== id));
  }

  async function banUser(m: Msg) {
    if (!confirm(`تعليق حساب ${m.name}؟`)) return;
    const { error } = await supabase.rpc("set_student_banned", { _target: m.user_id, _banned: true });
    if (error) return toast.error("تعذّر تعليق الحساب");
    await logActivity(user?.id, "تعليق حساب من الدردشة", m.name);
    toast.success("تم تعليق الحساب");
  }

  return (
    <AppShell>
      <div className="mb-2 flex gap-2">
        <span className="rounded-full bg-primary px-3 py-1 text-[11px] font-bold text-primary-foreground">الدردشة العامة</span>
        <Link to="/subjects" className="rounded-full border border-border px-3 py-1 text-[11px] font-bold">
          📚 دردشة المواد
        </Link>
      </div>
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
                <div className="relative">
                  <div
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openBar(m.id);
                    }}
                    onTouchStart={() => {
                      if (pressTimer.current) clearTimeout(pressTimer.current);
                      pressTimer.current = setTimeout(() => openBar(m.id), 450);
                    }}
                    onTouchEnd={() => {
                      if (pressTimer.current) clearTimeout(pressTimer.current);
                    }}
                    onTouchMove={() => {
                      if (pressTimer.current) clearTimeout(pressTimer.current);
                    }}
                    className={`select-none rounded-2xl px-3 py-2 ${
                      mine ? "bg-primary text-primary-foreground" : "bg-surface-2 text-foreground"
                    }`}
                  >
                    {!mine && <p className="text-[11px] font-bold opacity-70">{m.name}</p>}
                    <p className="text-sm leading-relaxed">{m.text}</p>
                  </div>
                  {reactionChips(m.id)}
                  {barFor === m.id && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute bottom-full z-20 mb-1 flex gap-1 rounded-full bg-card px-2 py-1 shadow-card"
                    >
                      {EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          aria-label={`رياكشن ${emoji}`}
                          onClick={() => {
                            void toggleReaction(m.id, emoji);
                            setBarFor(null);
                          }}
                          className="rounded-full px-1.5 py-1 text-lg leading-none hover:bg-surface-2"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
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

// deploy 1797710492

// deploy 1797710555

// deploy 1797710632

// deploy 1797710705

// deploy 1797710748
