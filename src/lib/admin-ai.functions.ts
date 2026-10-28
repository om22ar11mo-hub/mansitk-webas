import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error || !data) throw new Error("Forbidden: Admin access required");
}

export const askAdminAiAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        message: z.string().trim().min(1).max(10_000),
        history: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string().max(10_000),
            })
          )
          .optional()
          .default([]),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabase } = context;

    const geminiKey = process.env["GEMINI_API_KEY"] || process.env["VITE_GEMINI_API_KEY"];
    const groqKey = process.env["GROQ_API_KEY"] || process.env["VITE_GROQ_API_KEY"];

    const message = data.message.trim();

    // جلب كافة بيانات المنصة الحية
    const [profilesRes, booksRes, coursesRes, materialsRes, activityRes, ticketsRes, quizzesRes] =
      await Promise.all([
        supabase.from("profiles").select("id, name, phone, grade, city, created_at").limit(300),
        supabase.from("books").select("id, title, subject, view_count, download_count, created_at").limit(150),
        supabase.from("courses").select("id, title, description, created_at").limit(100),
        supabase.from("materials").select("id, title, course_id, created_at").limit(100),
        supabase.from("activity").select("user_id, event, detail, created_at").order("created_at", { ascending: false }).limit(60),
        supabase.from("support_tickets").select("id, subject, status, student_id, created_at").limit(50),
        supabase.from("quizzes").select("id, title, duration_minutes").limit(50),
      ]);

    const students = profilesRes.data || [];
    const books = booksRes.data || [];
    const courses = coursesRes.data || [];
    const materials = materialsRes.data || [];
    const activities = activityRes.data || [];
    const tickets = ticketsRes.data || [];
    const quizzes = quizzesRes.data || [];

    const adminDataContext = `
بيانات منصتك الحية الكاملة:

1. إجمالي الطلاب المسجلين (${students.length}):
${students
  .map(
    (s) =>
      `- طالب: "${s.name || 'بدون اسم'}" | هاتف: "${s.phone || 'غير مسجل'}" | صف: "${s.grade || 'غير محدد'}" | مدينة: "${s.city || 'غير محدد'}" | تاريخ التسجيل: "${s.created_at?.slice(0, 10)}"`
  )
  .join("\n")}

2. إجمالي الكتب والمذكرات (${books.length}):
${books
  .map(
    (b) =>
      `- كتاب: "${b.title}" | مادة: "${b.subject}" | مشاهدات: ${b.view_count || 0} | تحميلات: ${b.download_count || 0}`
  )
  .join("\n")}

3. إجمالي الكورسات (${courses.length}):
${courses.map((c) => `- كورس: "${c.title}"`).join("\n")}

4. الملفات والمواد (${materials.length} ملف)
5. الامتحانات (${quizzes.length} امتحان):
${quizzes.map((q) => `- امتحان: "${q.title}"`).join("\n")}

6. تذاكر الدعم الفني: ${tickets.length} تذكرة
7. آخر النشاطات بالمنصة:
${activities
  .slice(0, 25)
  .map((a) => `- [${a.created_at?.slice(0, 16)}] مستخدم (${a.user_id?.slice(0, 8)}): ${a.event} - ${a.detail || ''}`)
  .join("\n")}
`;

    const SYSTEM_PROMPT = `أنت "مساعد الإدارة الذكي" لمنصة "منصتك". تتحدث حصراً مع مدير المنصة.
معك قاعدة بيانات المنصة الحية بالكامل أعلاه.
مهامك:
1. الرد بدقة تامة على أي سؤال عن المنصة: إحصائيات، بيانات أي طالب (اسمه، رقمه، تاريخ تسجيله، نشاطه)، الكتب وتحميلاتها، والكورسات.
2. تقديم تحليلات إدارية وإجابات وافية وذكية بدون اختصار مخل أو ردود معلبة.
3. أسلوبك مهني وواضح ومفصل باللهجة المصرية الراقية.

${adminDataContext}`;

    // 1) Groq السريع الفوري (openai/gpt-oss-120b)
    if (groqKey) {
      try {
        const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${groqKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/gpt-oss-120b",
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              ...(data.history || []).slice(-6).map((h) => ({ role: h.role, content: h.content })),
              { role: "user", content: message },
            ],
          }),
        });

        if (groqRes.ok) {
          const resJson = await groqRes.json();
          const reply = resJson?.choices?.[0]?.message?.content;
          if (reply) return { reply };
        }
      } catch (e) {
        console.error("Admin Groq error:", e);
      }
    }

    // 2) Gemini 3 Flash الاحتياطي
    if (geminiKey) {
      try {
        const contents = [
          ...data.history.slice(-6).map((h) => ({
            role: h.role === "assistant" ? "model" : "user",
            parts: [{ text: h.content }],
          })),
          { role: "user", parts: [{ text: message }] },
        ];

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
              contents,
            }),
          }
        );

        if (res.ok) {
          const resJson = await res.json();
          const reply = resJson?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (reply) return { reply };
        }
      } catch (e) {
        console.error("Admin Gemini error:", e);
      }
    }

    return {
      reply: `مرحباً بك! لدينا في المنصة حالياً ${students.length} طالب مسجل، و${books.length} كتاب، و${courses.length} كورس. اسألني عن أي تفاصيل أو أي طالب وسأجيبك فوراً
في خطا .`,
    };
  });
