import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, SectionTitle } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUnreadDMs, type DirectMessage } from "@/hooks/use-direct-messages";

export const Route = createFileRoute("/_authenticated/messages")({
  head: () => ({
    meta: [
      { title: "رسايلي مع الإدارة | منصتك" },
      { name: "description", content: "محادثة خاصة بينك وبين إدارة منصتك." },
      { property: "og:title", content: "رسايلي مع الإدارة | منصتك" },
      { property: "og:description", content: "كلّم الإدارة جوة المنصة على طول." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MessagesPage,
});

function MessagesPage() {
  const { user } = useAuth();
  const uid = user?.id;
  const qc = useQueryClient();
  const { unread } = useUnreadDMs();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const thread = useQuery({
    queryKey: ["dm-thread", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("direct_messages")
        .select("*")
        .eq("student_id", uid!)
        .order("created_at")
        .limit(300);
      if (error) throw error;
      return (data ?? []) as DirectMessage[];
    },
  });

  useEffect(() => {
    if (!uid || unread.length === 0) return;
    void supabase
      .from("direct_messages")
      .update({ read_at: new Date().toISOString() })
      .in("id", unread.map((m) => m.id))
      .then(() => qc.invalidateQueries({ queryKey: ["dm-unread", uid] }));
  }, [uid, unread, qc]);

  useEffect(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), [thread.data?.length]);

  async function send() {
    const t = text.trim();
    if (!t || !uid) return;
    setBusy(true);
    const { error } = await supabase.from("direct_messages").insert({ student_id: uid, sender_id: uid, from_admin: false, text: t });
    setBusy(false);
    if (error) return toast.error("الرسالة موصلتش، جرّب تاني");
    setText("");
    void qc.invalidateQueries({ queryKey: ["dm-thread", uid] });
  }

  return (
    <AppShell>
      <SectionTitle icon="💬" title="رسايلك مع الإدارة" />
      <p className="mb-3 text-xs text-muted-foreground">المحادثة دي خاصة بينك وبين الإدارة بس. اسأل براحتك يا بطل 🫡</p>
      <div className="min-h-[50vh] space-y-2 rounded-2xl bg-card p-3 shadow-card">
        {(thread.data ?? []).length === 0 && (
          <p className="py-16 text-center text-sm text-muted-foreground">لسه مفيش رسايل… ابعت أول رسالة وإحنا معاك 👋</p>
        )}
        {(thread.data ?? []).map((m) => (
          <div key={m.id} className={`flex ${m.from_admin ? "justify-start" : "justify-end"}`}>
            <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.from_admin ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
              {m.from_admin && <p className="mb-0.5 text-[10px] font-bold opacity-80">الإدارة</p>}
              <p className="whitespace-pre-wrap">{m.text}</p>
              <p className="mt-1 text-[10px] opacity-60">{new Date(m.created_at).toLocaleString("ar-EG")}</p>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <div className="sticky bottom-24 mt-3 flex gap-2">
        <Input value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="اكتب رسالتك للإدارة…" />
        <Button onClick={send} disabled={busy || !text.trim()} aria-label="إرسال"><Send /></Button>
      </div>
    </AppShell>
  );
}
