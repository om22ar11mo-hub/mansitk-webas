// متابعة دردشات المواد من لوحة الإدارة: كل طالب، كل مادة، اللي سأله واللي المساعد رد بيه.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mic, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";

type Row = {
  id: string;
  user_id: string;
  subject: string;
  role: string;
  text: string;
  created_at: string;
  audio_path?: string | null;
};

type Person = { id: string; name: string | null; phone: string | null; grade: string | null };

export function AdminSubjectChats() {
  const [q, setQ] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "subject-chats"],
    queryFn: async () => {
      const [msgs, profs] = await Promise.all([
        supabase
          .from("subject_chat_messages")
          .select("id, user_id, subject, role, text, created_at, audio_path")
          .order("created_at", { ascending: false })
          .limit(800),
        supabase.from("profiles").select("id, name, phone, grade"),
      ]);
      if (msgs.error) throw msgs.error;
      return { rows: (msgs.data ?? []) as Row[], people: (profs.data ?? []) as Person[] };
    },
  });

  const people = useMemo(() => {
    const map = new Map<string, Person>();
    for (const p of data?.people ?? []) map.set(p.id, p);
    return map;
  }, [data]);

  const threads = useMemo(() => {
    const groups = new Map<string, { userId: string; subject: string; rows: Row[] }>();
    for (const r of data?.rows ?? []) {
      const key = `${r.user_id}::${r.subject}`;
      if (!groups.has(key)) groups.set(key, { userId: r.user_id, subject: r.subject, rows: [] });
      groups.get(key)!.rows.push(r);
    }
    const list = Array.from(groups.entries()).map(([key, g]) => {
      const person = people.get(g.userId);
      return {
        key,
        subject: g.subject,
        name: person?.name || "طالب",
        phone: person?.phone || "",
        grade: person?.grade || "",
        count: g.rows.length,
        last: g.rows[0]?.created_at ?? "",
        rows: g.rows.slice().reverse(),
      };
    });
    const term = q.trim();
    const filtered = term
      ? list.filter((t) => `${t.name} ${t.phone} ${t.subject} ${t.grade}`.includes(term))
      : list;
    return filtered.sort((a, b) => (a.last < b.last ? 1 : -1));
  }, [data, people, q]);

  if (isLoading) return <p className="py-8 text-center text-sm text-muted-foreground">جاري التحميل…</p>;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Search className="size-4 text-muted-foreground" />
        <Input
          placeholder="دوّر باسم الطالب أو الرقم أو المادة…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-10"
        />
      </div>
      <p className="text-xs text-muted-foreground">{threads.length} محادثة</p>

      {threads.map((t) => {
        const open = openKey === t.key;
        return (
          <div key={t.key} className="rounded-2xl bg-card p-3 shadow-card">
            <button
              type="button"
              onClick={() => setOpenKey(open ? null : t.key)}
              className="flex w-full items-center justify-between gap-2 text-start"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">
                  {t.name} — {t.subject}
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  {[t.phone, t.grade].filter(Boolean).join(" · ")} · {t.count} رسالة
                </span>
              </span>
              <span className="shrink-0 text-[11px] text-muted-foreground">
                {new Date(t.last).toLocaleDateString("ar-EG")}
              </span>
            </button>

            {open && (
              <div className="mt-3 space-y-2 border-t border-border pt-3">
                {t.rows.map((m) => {
                  const student = m.role === "user";
                  return (
                    <div key={m.id} className={`flex ${student ? "justify-start" : "justify-end"}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3 py-2 text-[12.5px] leading-relaxed ${
                          student ? "bg-primary text-primary-foreground" : "bg-surface text-foreground"
                        }`}
                      >
                        <span className="mb-1 block text-[10px] font-bold opacity-70">
                          {student ? "الطالب" : "المساعد"}
                          {m.audio_path ? " · 🎙️" : ""}
                        </span>
                        {m.text}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      {threads.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">مفيش محادثات مواد لسه.</p>
      )}
      <p className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
        <Mic className="size-3" /> الرسائل الصوتية معلمة بـ🎙️
      </p>
    </div>
  );
}
