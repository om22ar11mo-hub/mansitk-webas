/** أدوات الإدارة الإضافية: الكويزات، الرسائل الخاصة مع إشعارات حمراء، تقارير المتابعة، ومساعد الإدارة الذكي */
import { useEffect, useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2, Send, Bot, Sparkles, MessageSquare, Check, CheckCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { askAdminAiAssistant } from "@/lib/admin-ai.functions";
import { useServerFn } from "@tanstack/react-start";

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
                await supabase.from("quizzes").delete().eq("id", z.id);
                void qc.invalidateQueries({ queryKey: ["admin-quizzes", courseId] });
              }}><Trash2 className="size-4 text-destructive" /></Button>
            </div>
          ))}
        </div>
      )}

      {quizId && (
        <div className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
          <h4 className="font-extrabold">➕ إضافة سؤال</h4>
          <Input placeholder="نص السؤال" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            {opts.map((opt, i) => (
              <div key={i} className="flex items-center gap-1">
                <input type="radio" checked={correct === i} onChange={() => setCorrect(i)} />
                <Input placeholder={`اختيار ${i + 1}`} value={opt} onChange={(e) => {
                  const arr = [...opts];
                  arr[i] = e.target.value;
                  setOpts(arr);
                }} />
              </div>
            ))}
          </div>
          <Button
            disabled={!q.trim() || opts.some((o) => !o.trim())}
            onClick={async () => {
              const { error } = await supabase.from("quiz_questions").insert({
                quiz_id: quizId,
                question: q.trim(),
                options: opts.map((o) => o.trim()),
                correct_index: correct,
                position: (questions.data ?? []).length + 1,
              });
              if (error) return toast.error(error.message);
              setQ("");
              setOpts(["", "", "", ""]);
              toast.success("اتضاف السؤال ✅");
              void qc.invalidateQueries({ queryKey: ["admin-quiz-q", quizId] });
            }}
          >حفظ السؤال</Button>

          <div className="space-y-2 pt-2">
            {(questions.data ?? []).map((row, i) => (
              <div key={row.id} className="flex items-center justify-between rounded-xl border p-2 text-xs">
                <div>
                  <p className="font-bold">{i + 1}. {row.question}</p>
                  <p className="text-muted-foreground">الإجابة: {row.options[row.correct_index]}</p>
                </div>
                <Button size="icon" variant="ghost" className="size-6" onClick={async () => {
                  await supabase.from("quiz_questions").delete().eq("id", row.id);
                  void qc.invalidateQueries({ queryKey: ["admin-quiz-q", quizId] });
                }}><Trash2 className="size-3 text-destructive" /></Button>
              </div>
            ))}
          </div>

          <div className="space-y-2 pt-4">
            <h5 className="text-xs font-bold text-muted-foreground">إجابات الطلاب ({(attempts.data ?? []).length})</h5>
            {(attempts.data ?? []).map((att) => (
              <div key={att.id} className="flex items-center justify-between rounded-xl bg-muted/30 p-2 text-xs">
                <span>{att.name}</span>
                <span className="font-bold text-primary">{att.score} / {att.total} ({att.total > 0 ? Math.round((att.score / att.total) * 100) : 0}%)</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminDirectMessages() {
  const qc = useQueryClient();
  const studentsQuery = useStudents();
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [text, setText] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  // جلب كافة الرسائل مع تحديث مستمر
  const allDmsQuery = useQuery({
    queryKey: ["admin-all-dms"],
    refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("direct_messages")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(400);
      if (error) throw error;
      return data ?? [];
    },
  });

  const allDms = allDmsQuery.data ?? [];
  const students = studentsQuery.data ?? [];

  // تجميع عدد الرسائل غير المقروءة وآخر رسالة لكل طالب
  const studentMetaMap = new Map<
    string,
    { unreadCount: number; lastMessage?: string; lastTime?: string }
  >();

  for (const m of allDms) {
    const sId = m.student_id;
    const current = studentMetaMap.get(sId) || { unreadCount: 0 };
    if (!m.from_admin && !m.read_at) {
      current.unreadCount += 1;
    }
    if (!current.lastTime) {
      current.lastMessage = m.text;
      current.lastTime = m.created_at;
    }
    studentMetaMap.set(sId, current);
  }

  // ترتيب الطلاب: أصحاب الرسائل غير المقروءة في المقدمة أولاً
  const sortedStudents = [...students].sort((a, b) => {
    const metaA = studentMetaMap.get(a.id);
    const metaB = studentMetaMap.get(b.id);
    const unreadA = metaA?.unreadCount || 0;
    const unreadB = metaB?.unreadCount || 0;
    if (unreadA !== unreadB) return unreadB - unreadA;
    const timeA = metaA?.lastTime ? new Date(metaA.lastTime).getTime() : 0;
    const timeB = metaB?.lastTime ? new Date(metaB.lastTime).getTime() : 0;
    return timeB - timeA;
  });

  // رسائل الطالب المحدد
  const msgsQuery = useQuery({
    queryKey: ["admin-dms", selectedStudentId],
    enabled: !!selectedStudentId,
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("direct_messages")
        .select("*")
        .eq("student_id", selectedStudentId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  // تحديد رسائل الطالب كـ "مقروءة" فور فتح المحادثة
  useEffect(() => {
    if (!selectedStudentId) return;
    const unreadFromStudent = allDms.filter(
      (m) => m.student_id === selectedStudentId && !m.from_admin && !m.read_at
    );
    if (unreadFromStudent.length > 0) {
      void supabase
        .from("direct_messages")
        .update({ read_at: new Date().toISOString() })
        .eq("student_id", selectedStudentId)
        .eq("from_admin", false)
        .is("read_at", null)
        .then(() => {
          void qc.invalidateQueries({ queryKey: ["admin-all-dms"] });
          void qc.invalidateQueries({ queryKey: ["admin", "unread-dms-count"] });
        });
    }
  }, [selectedStudentId, allDms, qc]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgsQuery.data?.length]);
  const handleSendMessage = async (customText?: string) => {
    const content = (customText || text).trim();
    if (!content || !selectedStudentId) return;

    const { data: authUser } = await supabase.auth.getUser();
    const adminId = authUser.user?.id;
    if (!adminId) return toast.error("يجب تسجيل الدخول كمسؤول أولاً");

    const { error } = await supabase.from("direct_messages").insert({
      student_id: selectedStudentId,
      sender_id: adminId,
      from_admin: true,
      text: content,
    });

    if (error) {
      toast.error("تعذر إرسال الرسالة: " + error.message);
      return;
    }

    if (!customText) setText("");
    void qc.invalidateQueries({ queryKey: ["admin-dms", selectedStudentId] });
    void qc.invalidateQueries({ queryKey: ["admin-all-dms"] });
  };

  
  const handleQuickReact = async (emoji: string) => {
    await handleSendMessage(`تفاعل الإدارة: ${emoji}`);
  };

  const selectedStudent = students.find((s) => s.id === selectedStudentId);

  return (
    <div className="space-y-4 rounded-2xl bg-card p-4 shadow-card">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <div>
          <h3 className="font-extrabold text-sm flex items-center gap-2">
            <MessageSquare className="size-4 text-primary" />
            رسايل الطلاب الخاصة
          </h3>
          <p className="text-xs text-muted-foreground">تواصل مباشر وسريع مع كل طالب مع إشعارات الرسائل الجديدة</p>
        </div>
      </div>

      {/* قائمة الطلاب مع بادج الإشعار الأحمر */}
      <div className="space-y-1.5">
        <label className="text-xs font-bold text-muted-foreground block">اختر الطالب للمحادثة:</label>
        <div className="flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {sortedStudents.map((s) => {
            const meta = studentMetaMap.get(s.id);
            const unread = meta?.unreadCount || 0;
            const isSelected = s.id === selectedStudentId;

            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedStudentId(s.id)}
                className={`relative shrink-0 flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition-all border ${
                  isSelected
                    ? "bg-primary text-primary-foreground border-primary shadow-sm"
                    : "bg-surface hover:bg-muted border-border text-foreground"
                }`}
              >
                <span>{s.name}</span>
                {unread > 0 && (
                  <span className="flex size-5 items-center justify-center rounded-full bg-red-600 text-white text-[10px] font-black shadow-sm animate-pulse">
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {selectedStudentId && selectedStudent ? (
        <div className="space-y-3 rounded-2xl border border-border bg-surface-2/40 p-3">
          <div className="flex items-center justify-between border-b border-border/60 pb-2 text-xs">
            <span className="font-extrabold text-foreground">
              المحادثة مع: {selectedStudent.name} ({selectedStudent.phone || "بدون رقم"})
            </span>
            <div className="flex items-center gap-1">
              <span className="text-[11px] text-muted-foreground ml-1">تفاعل سريع:</span>
              {["👍", "❤️", "👏", "🫡"].map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => handleQuickReact(em)}
                  className="rounded p-1 text-sm hover:scale-125 transition-transform"
                  title={`إرسال ${em}`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-72 min-h-48 space-y-2 overflow-y-auto rounded-xl bg-card p-3 text-xs">
            {(msgsQuery.data ?? []).length === 0 ? (
              <p className="text-center text-muted-foreground py-8">لا توجد رسائل سابقة مع هذا الطالب.</p>
            ) : (
              (msgsQuery.data ?? []).map((m) => (
                <div
                  key={m.id}
                  className={`max-w-[85%] rounded-xl p-2.5 space-y-1 ${
                    m.from_admin
                      ? "mr-auto bg-primary text-primary-foreground"
                      : "ml-auto bg-surface border border-border text-foreground"
                  }`}
                >
                  <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                  <div className="flex items-center justify-between gap-2 text-[9px] opacity-70">
                    <span>
                      {new Date(m.created_at).toLocaleTimeString("ar-EG", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    {m.from_admin && (
                      <span>{m.read_at ? <CheckCheck className="size-3 inline" /> : <Check className="size-3 inline" />}</span>
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="flex gap-2">
            <Input
              placeholder="اكتب ردك للطالب..."
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleSendMessage();
                }
              }}
              className="text-xs h-10"
            />
            <Button onClick={() => handleSendMessage()} disabled={!text.trim()} className="h-10 px-4">
              <Send className="size-4" />
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-center text-xs text-muted-foreground py-6">اختر طالباً من الأعلى لعرض الرسائل والرد عليه فوراً.</p>
      )}
    </div>
  );
}

export function AdminProgress() {
  const students = useStudents();
  const [studentId, setStudentId] = useState("");

  const stats = useQuery({
    queryKey: ["admin-prog", studentId],
    enabled: !!studentId,
    queryFn: async () => {
            const [v, n, a] = await Promise.all([
        supabase.from("video_progress").select("video_id, watched_seconds").eq("user_id", studentId),
        supabase.from("private_notes").select("id").eq("user_id", studentId),
        supabase.from("quiz_attempts").select("score, total").eq("user_id", studentId),
      ]);
      const avg = a.data?.length
        ? Math.round(a.data.reduce((acc, c) => acc + ((c.total ?? 0) > 0 ? ((c.score ?? 0) / (c.total ?? 1)) * 100 : 0), 0) / a.data.length)
        : 0;
      return { videos: v.data?.length ?? 0, notes: n.data?.length ?? 0, avgQuiz: avg, quizzes: a.data?.length ?? 0 };
    },
  });

  return (
    <div className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
      <h3 className="font-extrabold">📊 تقرير متابعة الطالب</h3>
      <Select value={studentId} onValueChange={setStudentId}>
        <SelectTrigger><SelectValue placeholder="اختار الطالب لعرض التقرير" /></SelectTrigger>
        <SelectContent>{(students.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.name} ({s.phone ?? "بدون رقم"})</SelectItem>)}</SelectContent>
      </Select>
      {studentId && stats.data && (
        <div className="grid grid-cols-2 gap-2 text-center text-xs">
          <div className="rounded-xl bg-primary/10 p-3"><p className="text-xl font-extrabold text-primary">{stats.data.videos}</p><p className="text-muted-foreground">فيديو شاهده</p></div>
          <div className="rounded-xl bg-secondary/20 p-3"><p className="text-xl font-extrabold">{stats.data.notes}</p><p className="text-muted-foreground">ملاحظة سجلها</p></div>
          <div className="rounded-xl bg-secondary/20 p-3"><p className="text-xl font-extrabold">{stats.data.quizzes}</p><p className="text-muted-foreground">امتحان أداه</p></div>
          <div className="rounded-xl bg-primary/10 p-3"><p className="text-xl font-extrabold text-primary">{stats.data.avgQuiz}%</p><p className="text-muted-foreground">متوسط درجاته</p></div>
        </div>
      )}
    </div>
  );
}

export function AdminAiUsage() {
  const { data: res, isLoading } = useQuery({
    queryKey: ["admin-ai-activity"],
    queryFn: async () => {
      const [aiChatRes, aiImgRes, recentLogsRes] = await Promise.all([
        supabase.from("activity").select("id, user_id", { count: "exact" }).eq("event", "ai_chat"),
        supabase.from("activity").select("id, user_id", { count: "exact" }).eq("event", "ai_image"),
        supabase.from("activity").select("id, user_id, event, detail, created_at").in("event", ["ai_chat", "ai_image"]).order("created_at", { ascending: false }).limit(20),
      ]);
           const userIds = [...new Set((recentLogsRes.data ?? []).map((l) => l.user_id).filter((id): id is string => Boolean(id)))];
      const { data: profiles } = userIds.length ? await supabase.from("profiles").select("id, name, phone").in("id", userIds) : { data: [] };
      const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
      const recentLogs = (recentLogsRes.data ?? []).map((l) => {
        const p = l.user_id ? profileMap.get(l.user_id) : undefined;
        return {
          ...l,
          studentName: p?.name ?? "طالب",
          studentPhone: p?.phone ?? "بدون رقم",
        };
      }); 
      return { totalQuestions: aiChatRes.count ?? 0, totalImages: aiImgRes.count ?? 0, recentLogs };
    },
  });

  if (isLoading) return <p className="text-xs text-muted-foreground">جاري تحميل إحصائيات الذكاء الاصطناعي...</p>;

  return (
    <div className="space-y-4 rounded-2xl bg-card p-4 shadow-card">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <h3 className="text-sm font-extrabold text-foreground">🤖 نشاط واستخدام المساعد الذكي</h3>
      </div>
      <div className="grid grid-cols-2 gap-3 text-center text-xs">
        <div className="rounded-xl bg-primary/10 p-3 border border-primary/20">
          <p className="text-2xl font-black text-primary">{res?.totalQuestions ?? 0}</p>
          <p className="text-muted-foreground mt-1">سؤال تم طرحه</p>
        </div>
        <div className="rounded-xl bg-secondary/30 p-3 border border-border">
          <p className="text-2xl font-black">{res?.totalImages ?? 0}</p>
          <p className="text-muted-foreground mt-1">طلب صور / وسائط</p>
        </div>
      </div>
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

const ADMIN_AI_STORAGE_KEY = "mansitk_admin_ai_chat_v2";

export function AdminAiAssistantBox() {
  const [query, setQuery] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [chatLog, setChatLog] = useState<{ role: "user" | "assistant"; text: string }[]>(() => {
    try {
      const saved = localStorage.getItem(ADMIN_AI_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return [
      {
        role: "assistant",
        text: "مرحباً يا فندم! أنا مساعد الإدارة الذكي، مطلع على كافة تفاصيل المنصة (الطلاب، أرقامهم، الكتب، الكورسات، رسايل الطلاب، ونشاطاتهم) والكتب الخارجية. اسألني كتابة أو بالمايك الصوتي وسأجيبك فوراً.",
      },
    ];
  });
  const [loading, setLoading] = useState(false);
  const callAdminAi = useServerFn(askAdminAiAssistant);

  // حفظ المحادثة تلقائياً في localStorage لضمان عدم ضياعها أبداً
  useEffect(() => {
    try {
      localStorage.setItem(ADMIN_AI_STORAGE_KEY, JSON.stringify(chatLog));
    } catch {}
  }, [chatLog]);

  const clearHistory = () => {
    if (!confirm("هل تريد مسح محادثة مساعد الإدارة والبدء من جديد؟")) return;
    const initial = [
      {
        role: "assistant" as const,
        text: "تم مسح المحادثة السابقة. تفضل بسؤالك الجديد عن أي بيانات بالمنصة أو خارجها!",
      },
    ];
    setChatLog(initial);
    try {
      localStorage.setItem(ADMIN_AI_STORAGE_KEY, JSON.stringify(initial));
    } catch {}
    toast.success("تم مسح السجل بنجاح");
  };

  const toggleMic = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      toast.error("متصفحك لا يدعم الإملاء الصوتي");
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "ar-EG";
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsListening(true);
        toast.info("🎙️ تحدث وسأكتب استفسارك فوراً...");
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          setQuery((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };

      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);

      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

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
      toast.success("تم تجهيز الرد بنجاح ✅");
    } catch {
      toast.error("تعذر جلب البيانات من المساعد الإداري");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card space-y-4">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <div className="flex size-9 items-center justify-center rounded-xl bg-purple-600 text-white">
            <Bot className="size-5" />
          </div>
          <div>
            <h3 className="font-extrabold text-sm">مساعد الإدارة الذكي الشامل</h3>
            <p className="text-xs text-muted-foreground">استعلام شامل عن المنصة والطلاب والكتب الخارجية</p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={clearHistory}
          className="text-xs text-muted-foreground hover:text-destructive"
          title="مسح سجل المحادثة"
        >
          <Trash2 className="size-3.5 ml-1" />
          مسح المحادثة
        </Button>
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
            <span>جاري استخراج بيانات المنصة وتحليل الرد...</span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSend()}
          placeholder="مثال: من آخر طالب أرسل رسالة؟ أو تفاصيل كتاب سلاح التلميذ؟"
          className="text-xs h-10"
        />
        <Button
          type="button"
          onClick={toggleMic}
          variant="outline"
          className={`h-10 px-3 border-border ${
            isListening ? "bg-red-500/10 text-red-500 border-red-500 animate-pulse" : "text-muted-foreground hover:text-foreground"
          }`}
          title="تسجيل صوتي"
        >
          🎙️
        </Button>
        <Button onClick={handleSend} disabled={loading || !query.trim()} className="h-10 px-4 bg-purple-600 hover:bg-purple-700">
          <Send className="size-4" />
        </Button>
      </div>
    </div>
  );
}
