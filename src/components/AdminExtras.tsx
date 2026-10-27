/** أدوات الإدارة الإضافية: الكويزات، الرسائل الخاصة، تقارير المتابعة */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/AppShell";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function useCourses() {
  return useQuery({
    queryKey: ["admin-courses-lite"],
    queryFn: async () => (await supabase.from("courses").select("id, title").order("created_at")).data ?? [],
  });
}
function useStudents() {
  return useQuery({
    queryKey: ["admin-students-lite"],
    queryFn: async () => (await supabase.from("profiles").select("id, name, phone").order("name")).data ?? [],
  });
}

export function AdminQuizzes() {
  const qc = useQueryClient();
  const courses = useCourses();
  const [courseId, setCourseId] = useState("");
  const [title, setTitle] = useState("");
  const [mins, setMins] = useState("20");
  const [quizId, setQuizId] = useState("");
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", "", "", ""]);
  const [correct, setCorrect] = useState(0);
  const [topic, setTopic] = useState("");

  const quizzes = useQuery({
    queryKey: ["admin-quizzes", courseId],
    enabled: !!courseId,
    queryFn: async () => (await supabase.from("quizzes").select("*").eq("course_id", courseId).order("created_at")).data ?? [],
  });
  const questions = useQuery({
    queryKey: ["admin-quiz-q", quizId],
    enabled: !!quizId,
    queryFn: async () => (await supabase.from("quiz_questions").select("*").eq("quiz_id", quizId).order("position")).data ?? [],
  });
  const attempts = useQuery({
    queryKey: ["admin-quiz-attempts", quizId],
    enabled: !!quizId,
    queryFn: async () => {
      const { data } = await supabase.from("quiz_attempts").select("*").eq("quiz_id", quizId).order("created_at", { ascending: false });
      const ids = [...new Set((data ?? []).map((a) => a.user_id))];
      const { data: profs } = ids.length ? await supabase.from("profiles").select("id, name").in("id", ids) : { data: [] };
      return (data ?? []).map((a) => ({ ...a, name: profs?.find((p) => p.id === a.user_id)?.name ?? "طالب" }));
    },
  });

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
        <h3 className="font-extrabold">📝 امتحان جديد</h3>
        <Select value={courseId} onValueChange={(v) => { setCourseId(v); setQuizId(""); }}>
          <SelectTrigger><SelectValue placeholder="اختار الكورس" /></SelectTrigger>
          <SelectContent>{(courses.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>)}</SelectContent>
        </Select>
        <Input placeholder="اسم الامتحان" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Input type="number" min={1} placeholder="المدة بالدقايق" value={mins} onChange={(e) => setMins(e.target.value)} />
        <Button
          disabled={!courseId || !title.trim()}
          onClick={async () => {
            const { error } = await supabase.from("quizzes").insert({ course_id: courseId, title: title.trim(), duration_minutes: Math.max(1, Number(mins) || 20) });
            if (error) return toast.error(error.message);
            setTitle("");
            toast.success("اتعمل الامتحان ✅");
            void qc.invalidateQueries({ queryKey: ["admin-quizzes", courseId] });
          }}
        >إضافة امتحان</Button>
      </div>

      {courseId && (
        <div className="space-y-2">
          {(quizzes.data ?? []).map((z) => (
            <div key={z.id} className={`flex items-center gap-2 rounded-xl p-3 ${z.id === quizId ? "bg-secondary" : "bg-card"}`}>
              <button className="flex-1 text-right font-bold" onClick={() => setQuizId(z.id)}>{z.title} · {z.duration_minutes} د</button>
              <Button size="icon" variant="ghost" onClick={async () => {
                if (!confirm("تمسح الامتحان؟")) return;
                await supabase.from("quizzes").delete().eq("id", z.id);
                if (quizId === z.id) setQuizId("");
                void qc.invalidateQueries({ queryKey: ["admin-quizzes", courseId] });
              }}><Trash2 /></Button>
            </div>
          ))}
        </div>
      )}

      {quizId && (
        <>
          <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">➕ سؤال جديد</h3>
            <Textarea placeholder="نص السؤال" value={q} onChange={(e) => setQ(e.target.value)} />
            {opts.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <input type="radio" checked={correct === i} onChange={() => setCorrect(i)} aria-label="الإجابة الصح" />
                <Input placeholder={`اختيار ${i + 1}`} value={o} onChange={(e) => setOpts((a) => a.map((x, j) => (j === i ? e.target.value : x)))} />
              </div>
            ))}
            <p className="text-xs text-muted-foreground">علّم الدايرة جنب الإجابة الصح</p>
            <Input placeholder="الموضوع/الدرس (عشان تحليل نقاط الضعف)" value={topic} onChange={(e) => setTopic(e.target.value)} />
            <Button onClick={async () => {
              const options = opts.map((o) => o.trim()).filter(Boolean);
              if (!q.trim() || options.length < 2) return toast.error("اكتب السؤال واختيارين على الأقل");
              if (!opts[correct]?.trim()) return toast.error("الإجابة الصح فاضية");
              const correctIndex = options.indexOf(opts[correct].trim());
              const { error } = await supabase.from("quiz_questions").insert({
                quiz_id: quizId, question: q.trim(), options, correct_index: correctIndex, topic: topic.trim() || null, position: questions.data?.length ?? 0,
              });
              if (error) return toast.error(error.message);
              setQ(""); setOpts(["", "", "", ""]); setCorrect(0);
              void questions.refetch();
            }}>حفظ السؤال</Button>
          </div>
          <div className="space-y-2">
            {(questions.data ?? []).map((x, i) => (
              <div key={x.id} className="flex items-start gap-2 rounded-xl bg-card p-3 text-sm">
                <div className="flex-1">
                  <p className="font-bold">{i + 1}. {x.question}</p>
                  <p className="text-xs text-primary">✔ {x.options[x.correct_index]}{x.topic ? ` · ${x.topic}` : ""}</p>
                </div>
                <Button size="icon" variant="ghost" onClick={async () => { await supabase.from("quiz_questions").delete().eq("id", x.id); void questions.refetch(); }}><Trash2 /></Button>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <h3 className="font-extrabold">📊 نتايج الطلاب ونقاط الضعف</h3>
            {(attempts.data ?? []).length === 0 ? <EmptyState text="لسه محدش امتحن" /> : (attempts.data ?? []).map((a) => (
              <div key={a.id} className="rounded-xl bg-card p-3 text-sm">
                <p className="font-bold">{a.name} — {a.score}/{a.total}</p>
                {a.weak_topics.length > 0 && <p className="text-xs text-destructive">ضعيف في: {a.weak_topics.join("، ")}</p>}
                {a.analysis && <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{a.analysis}</p>}
                <p className="text-[11px] text-muted-foreground">{new Date(a.created_at).toLocaleString("ar-EG")}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function AdminDirectMessages() {
  const { user } = useAuth();
  const students = useStudents();
  const [sid, setSid] = useState("");
  const [search, setSearch] = useState("");
  const [text, setText] = useState("");
  const qc = useQueryClient();

  const thread = useQuery({
    queryKey: ["admin-dm", sid],
    enabled: !!sid,
    refetchInterval: 10000,
    queryFn: async () => (await supabase.from("direct_messages").select("*").eq("student_id", sid).order("created_at")).data ?? [],
  });

  useEffect(() => {
    if (!sid) return;
    const ch = supabase.channel(`admin-dm-${sid}-${Math.random().toString(36).slice(2)}`).on("postgres_changes", { event: "*", schema: "public", table: "direct_messages", filter: `student_id=eq.${sid}` }, () => void qc.invalidateQueries({ queryKey: ["admin-dm", sid] })).subscribe();
    void supabase.from("direct_messages").update({ read_at: new Date().toISOString() }).eq("student_id", sid).eq("from_admin", false).is("read_at", null).then(() => qc.invalidateQueries({ queryKey: ["admin-dm-inbox"] }));
    return () => { void supabase.removeChannel(ch); };
  }, [sid, qc]);

  const inbox = useQuery({
    queryKey: ["admin-dm-inbox"],
    refetchInterval: 10000,
    queryFn: async () => (await supabase.from("direct_messages").select("student_id, read_at, created_at").eq("from_admin", false).order("created_at", { ascending: false }).limit(1000)).data ?? [],
  });

  useEffect(() => {
    const ch = supabase.channel(`admin-dm-inbox-${Math.random().toString(36).slice(2)}`).on("postgres_changes", { event: "*", schema: "public", table: "direct_messages" }, () => void qc.invalidateQueries({ queryKey: ["admin-dm-inbox"] })).subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  const stats = new Map<string, { unread: number; last: string }>();
  for (const m of inbox.data ?? []) {
    const s = stats.get(m.student_id) ?? { unread: 0, last: m.created_at };
    if (!m.read_at) s.unread++;
    stats.set(m.student_id, s);
  }

  const list = (students.data ?? [])
    .filter((s) => !search.trim() || s.name.includes(search.trim()) || (s.phone ?? "").includes(search.trim()))
    .sort((a, b) => {
      const sa = stats.get(a.id), sb = stats.get(b.id);
      if ((sb?.unread ?? 0) !== (sa?.unread ?? 0)) return (sb?.unread ? 1 : 0) - (sa?.unread ? 1 : 0) || (sb?.last ?? "").localeCompare(sa?.last ?? "");
      return (sb?.last ?? "").localeCompare(sa?.last ?? "");
    });

  return (
    <div className="space-y-3">
      <Input placeholder="دوّر على طالب بالاسم أو الرقم" value={search} onChange={(e) => setSearch(e.target.value)} />
      {!sid ? (
        <div className="max-h-96 space-y-1 overflow-y-auto">
          {list.slice(0, 100).map((s) => {
            const n = stats.get(s.id)?.unread ?? 0;
            return (
              <button key={s.id} className={`flex w-full items-center justify-between gap-2 rounded-xl p-3 text-right text-sm font-bold ${n ? "bg-primary/15 ring-1 ring-primary" : "bg-card"}`} onClick={() => { setSid(s.id); void qc.invalidateQueries({ queryKey: ["admin-dm-inbox"] }); }}>
                <span className="min-w-0 truncate">{s.name} <span className="text-xs text-muted-foreground" dir="ltr">{s.phone}</span></span>
                {n > 0 && <span className="flex min-w-6 shrink-0 items-center justify-center rounded-full bg-destructive px-1.5 text-xs font-extrabold leading-6 text-destructive-foreground">{n}</span>}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2 rounded-2xl bg-card p-3 shadow-card">
          <div className="flex items-center justify-between">
            <p className="font-extrabold">💬 {students.data?.find((s) => s.id === sid)?.name}</p>
            <Button size="sm" variant="ghost" onClick={() => setSid("")}>رجوع</Button>
          </div>
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {(thread.data ?? []).length === 0 && <p className="text-center text-xs text-muted-foreground">ابدأ الكلام 👋</p>}
            {(thread.data ?? []).map((m) => (
              <div key={m.id} className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${m.from_admin ? "mr-auto bg-primary text-primary-foreground" : "ml-auto bg-muted"}`}>{m.text}</div>
            ))}
          </div>
          <div className="flex gap-2">
            <Input value={text} placeholder="اكتب رسالتك…" onChange={(e) => setText(e.target.value)} />
            <Button size="icon" disabled={!text.trim()} onClick={async () => {
              const { error } = await supabase.from("direct_messages").insert({ student_id: sid, sender_id: user!.id, from_admin: true, text: text.trim() });
              if (error) return toast.error(error.message);
              setText("");
              void thread.refetch();
            }}><Send /></Button>
          </div>
        </div>
      )}
    </div>
  );
}

const fmt = (s: number) => {
  const t = Math.max(0, Math.round(s));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return h ? `${h} س ${m} د ${sec} ث` : `${m} د ${sec} ث`;
};

export function AdminProgress() {
  const courses = useCourses();
  const [courseId, setCourseId] = useState("");
  const data = useQuery({
    queryKey: ["admin-progress", courseId],
    enabled: !!courseId,
    queryFn: async () => {
      const [{ data: prog }, { data: acts }] = await Promise.all([
        supabase.from("video_progress").select("*, videos(title)").eq("course_id", courseId),
        supabase.from("activity").select("user_id, event, detail, created_at").in("event", ["material_open", "material_download", "book_view", "book_download"]).order("created_at", { ascending: false }).limit(500),
      ]);
      const ids = [...new Set([...(prog ?? []).map((p) => p.user_id), ...(acts ?? []).map((a) => a.user_id).filter(Boolean) as string[]])];
      const { data: profs } = ids.length ? await supabase.from("profiles").select("id, name, phone").in("id", ids) : { data: [] };
      const byUser = new Map<string, { name: string; phone: string | null; total: number; rows: typeof prog; files: string[] }>();
      for (const p of prog ?? []) {
        const pr = profs?.find((x) => x.id === p.user_id);
        const e = byUser.get(p.user_id) ?? { name: pr?.name ?? "طالب", phone: pr?.phone ?? null, total: 0, rows: [], files: [] };
        e.total += p.watched_seconds;
        e.rows!.push(p);
        byUser.set(p.user_id, e);
      }
      for (const a of acts ?? []) {
        const e = a.user_id ? byUser.get(a.user_id) : undefined;
        if (e) e.files.push(`${a.event.includes("download") ? "حمّل" : "فتح"}: ${a.detail ?? ""}`);
      }
      return [...byUser.values()].sort((a, b) => b.total - a.total);
    },
  });

  return (
    <div className="space-y-3">
      <Select value={courseId} onValueChange={setCourseId}>
        <SelectTrigger><SelectValue placeholder="اختار الكورس" /></SelectTrigger>
        <SelectContent>{(courses.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>)}</SelectContent>
      </Select>
      {courseId && (data.data ?? []).length === 0 && <EmptyState text="لسه محدش شاف الكورس ده" />}
      {(data.data ?? []).length > 0 && <p className="rounded-xl bg-primary/15 p-3 text-sm font-extrabold">👀 شاف الكورس {(data.data ?? []).length} طالب</p>}
      {(data.data ?? []).map((u, i) => (
        <div key={i} className="space-y-1 rounded-xl bg-card p-3 text-sm">
          <p className="font-extrabold">{u.name} <span className="text-xs text-muted-foreground" dir="ltr">{u.phone}</span></p>
          <p className="text-xs text-primary">إجمالي المشاهدة: {fmt(u.total)}</p>
          {u.rows!.map((r) => (
            <p key={r.video_id} className="text-xs">
              ▶️ {(r.videos as { title: string } | null)?.title ?? "فيديو"} — {fmt(r.watched_seconds)}
              {r.duration_seconds ? ` من ${fmt(r.duration_seconds)} (${Math.min(100, Math.round((r.watched_seconds / r.duration_seconds) * 100))}%)` : ""} {r.completed ? "✅ خلّصه" : "⏳ لسه"}
            </p>
          ))}
          {u.files.slice(0, 5).map((f, j) => <p key={j} className="text-xs text-muted-foreground">📎 {f}</p>)}
        </div>
      ))}
    </div>
  );
}
export function AdminAiUsage() {
  const qc = useQueryClient();
  const data = useQuery({
    queryKey: ["admin-ai-usage"],
    queryFn: async () => {
      const { data: logs } = await supabase
        .from("activity")
        .select("id, user_id, event, detail, created_at")
        .in("event", ["ai_chat", "ai_image"])
        .order("created_at", { ascending: false })
        .limit(300);

      const userIds = [...new Set((logs ?? []).map((l) => l.user_id).filter(Boolean) as string[])];
      const { data: profs } = userIds.length
        ? await supabase.from("profiles").select("id, name, phone").in("id", userIds)
        : { data: [] };

      const userMap = new Map((profs ?? []).map((p) => [p.id, p]));

      // إحصائيات الاستخدام
      let mathCount = 0;
      let summaryCount = 0;
      let codeCount = 0;
      let imageCount = 0;
      let generalCount = 0;

      const userUsage = new Map<string, { name: string; phone: string | null; count: number; lastUsed: string }>();

      for (const log of logs ?? []) {
        const u = log.user_id ? userMap.get(log.user_id) : null;
        if (log.user_id) {
          const existing = userUsage.get(log.user_id) || {
            name: u?.name || "طالب",
            phone: u?.phone || "غير مسجل",
            count: 0,
            lastUsed: log.created_at,
          };
          existing.count += 1;
          userUsage.set(log.user_id, existing);
        }

        const d = log.detail || "";
        if (log.event === "ai_image") imageCount++;
        else if (d.includes("حل مسائل")) mathCount++;
        else if (d.includes("شرح وتلخيص")) summaryCount++;
        else if (d.includes("أكواد")) codeCount++;
        else generalCount++;
      }

      return {
        totalQueries: logs?.length || 0,
        uniqueStudents: userUsage.size,
        studentsList: [...userUsage.values()].sort((a, b) => b.count - a.count),
        breakdown: { mathCount, summaryCount, codeCount, imageCount, generalCount },
        recentLogs: (logs ?? []).slice(0, 40).map((l) => ({
          ...l,
          studentName: l.user_id ? userMap.get(l.user_id)?.name || "طالب" : "مجهول",
          studentPhone: l.user_id ? userMap.get(l.user_id)?.phone || "" : "",
        })),
      };
    },
  });

  const res = data.data;

  return (
    <div className="space-y-4">
      {/* بطاقات الإحصاءات السريعة */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl bg-card p-3 text-center shadow-sm">
          <p className="text-xs text-muted-foreground">الطلاب المستخدمين</p>
          <p className="text-xl font-black text-primary">{res?.uniqueStudents || 0}</p>
        </div>
        <div className="rounded-xl bg-card p-3 text-center shadow-sm">
          <p className="text-xs text-muted-foreground">إجمالي الأسئلة</p>
          <p className="text-xl font-black text-foreground">{res?.totalQueries || 0}</p>
        </div>
        <div className="rounded-xl bg-card p-3 text-center shadow-sm">
          <p className="text-xs text-muted-foreground">حل مسائل وتمارين</p>
          <p className="text-xl font-black text-warning">{res?.breakdown.mathCount || 0}</p>
        </div>
        <div className="rounded-xl bg-card p-3 text-center shadow-sm">
          <p className="text-xs text-muted-foreground">توليد ورسم صور</p>
          <p className="text-xl font-black text-accent">{res?.breakdown.imageCount || 0}</p>
        </div>
      </div>

      {/* تصنيف نوع الاستخدام الأكثر طلباً */}
      <div className="rounded-xl bg-card p-3 shadow-sm">
        <h4 className="mb-2 text-xs font-bold text-muted-foreground">📊 أكثر مجالات استخدام الـ AI:</h4>
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
          <div className="rounded-lg bg-surface p-2">📐 حل مسائل: <b>{res?.breakdown.mathCount}</b></div>
          <div className="rounded-lg bg-surface p-2">📝 تلخيص وشرح: <b>{res?.breakdown.summaryCount}</b></div>
          <div className="rounded-lg bg-surface p-2">💻 أكواد وبرمجة: <b>{res?.breakdown.codeCount}</b></div>
          <div className="rounded-lg bg-surface p-2">🎨 صور وتصميم: <b>{res?.breakdown.imageCount}</b></div>
          <div className="rounded-lg bg-surface p-2">💬 أسئلة عامة وكلام: <b>{res?.breakdown.generalCount}</b></div>
        </div>
      </div>

      {/* قائمة الطلاب الذين استخدموا الـ AI */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-muted-foreground">👥 الطلاب المستخدمين للـ AI:</h4>
        {(res?.studentsList ?? []).length === 0 ? (
          <p className="rounded-xl bg-card p-4 text-center text-xs text-muted-foreground">لسه مفيش طلاب استخدموا الـ AI</p>
        ) : (
          (res?.studentsList ?? []).map((s, idx) => (
            <div key={idx} className="flex items-center justify-between rounded-xl bg-card p-2.5 text-xs shadow-sm">
              <div>
                <p className="font-bold text-foreground">{s.name}</p>
                <p className="text-[11px] text-muted-foreground" dir="ltr">{s.phone}</p>
              </div>
              <span className="rounded-full bg-primary/15 px-2.5 py-1 font-bold text-primary">
                {s.count} سؤال
              </span>
            </div>
          ))
        )}
      </div>

      {/* أحدث الأسئلة التي طُرحت */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-muted-foreground">🕐 آخر ما سُئل في الـ AI:</h4>
        {(res?.recentLogs ?? []).map((l) => (
          <div key={l.id} className="rounded-xl bg-card p-2.5 text-xs shadow-sm">
            <div className="mb-1 flex items-center justify-between">
              <span className="font-bold text-primary">{l.studentName} ({l.studentPhone})</span>
              <span className="text-[10px] text-muted-foreground">{new Date(l.created_at).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}</span>
            </div>
            <p className="text-foreground">{l.detail || (l.event === "ai_image" ? "طلب توليد صورة" : "سؤال دراسي")}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
import { askAdminAiAssistant } from "@/lib/admin-ai.functions";
import { useServerFn } from "@tanstack/react-start";
import { Bot, Sparkles, Send } from "lucide-react";

export function AdminAiAssistantBox() {
  const [query, setQuery] = useState("");
  const [chatLog, setChatLog] = useState<{ role: "user" | "assistant"; text: string }[]>([
    {
      role: "assistant",
      text: "مرحباً يا فندم! أنا مساعد الإدارة الذكي. اكتب لي اسم أي طالب أو اسألني عن أي تفاصيل أو نشاط في المنصة وسأجيبك فوراً.",
    },
  ]);
  const [loading, setLoading] = useState(false);
  const callAdminAi = useServerFn(askAdminAiAssistant);

  const handleSend = async () => {
    if (!query.trim() || loading) return;
    const userText = query.trim();
    setChatLog((prev) => [...prev, { role: "user", text: userText }]);
    setQuery("");
    setLoading(true);

    try {
      const res = await callAdminAi({
        data: {
          message: userText,
          history: chatLog.map((m) => ({ role: m.role, content: m.text })),
        },
      });
      setChatLog((prev) => [...prev, { role: "assistant", text: res.reply }]);
    } catch {
      toast.error("تعذر جلب البيانات من المساعد الإداري");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card space-y-4">
      <div className="flex items-center gap-2 border-b border-border pb-3">
        <div className="flex size-9 items-center justify-center rounded-xl bg-purple-600 text-white">
          <Bot className="size-5" />
        </div>
        <div>
          <h3 className="font-extrabold text-sm">مساعد الإدارة الذكي</h3>
          <p className="text-xs text-muted-foreground">استعلام فوري عن الطلاب، النشاط، والبيانات</p>
        </div>
      </div>

      <div className="max-h-96 min-h-60 overflow-y-auto space-y-3 p-2 bg-muted/30 rounded-xl">
        {chatLog.map((m, idx) => (
          <div
            key={idx}
            className={`p-3 rounded-xl text-xs leading-relaxed max-w-[85%] whitespace-pre-wrap ${
              m.role === "user"
                ? "bg-purple-600 text-white mr-auto"
                : "bg-background border border-border text-foreground ml-auto"
            }`}
          >
            {m.text}
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground p-2">
            <Sparkles className="size-4 text-purple-600 animate-spin" />
            <span>جاري استخراج بيانات المنصة...</span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSend()}
          placeholder="مثال: هاتلي تفاصيل الطالب عمر، دخل امتى وعمل إيه؟"
          className="text-xs h-10"
        />
        <Button onClick={handleSend} disabled={loading || !query.trim()} className="h-10 px-4 bg-purple-600 hover:bg-purple-700">
          <Send className="size-4" />
        </Button>
      </div>
    </div>
  );
}

