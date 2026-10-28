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
    const fallbackKey = process.env["LOVABLE_API_KEY"] || process.env["OPENAI_API_KEY"];

    const message = data.message.trim();

    // جلب جميع بيانات المنصة الحية (الطلاب، الكتب، الكورسات، المواد، النشاط، التذاكر)
    const [
      profilesRes,
      booksRes,
      coursesRes,
      materialsRes,
      teachersRes,
      ticketsRes,
      activityRes,
      quizzesRes,
    ] = await Promise.all([
      supabase.from("profiles").select("id, name, phone, grade, city, created_at").limit(300),
      supabase.from("books").select("id, title, subject, view_count, download_count, created_at").limit(150),
      supabase.from("courses").select("id, title, description, created_at").limit(100),
      supabase.from("materials").select("id, title, course_id, created_at").limit(100),
      supabase.from("youtube_links").select("id, name, subject, url").limit(50),
      supabase.from("support_tickets").select("id, subject, status, student_id, created_at").limit(50),
      supabase.from("activity").select("user_id, event, detail, created_at").order("created_at", { ascending: false }).limit(60),
      supabase.from("quizzes").select("id, title, duration_minutes").limit(50),
    ]);

    const students = profilesRes.data || [];
    const books = booksRes.data || [];
    const courses = coursesRes.data || [];
    const materials = materialsRes.data || [];
    const teachers = teachersRes.data || [];
    const activities = activityRes.data || [];
    const tickets = ticketsRes.data || [];
    const quizzes = quizzesRes.data || [];

    const adminDataContext = `
📊 إحصائيات وبيانات المنصة الحالية الشاملة:
1. إجمالي الطلاب والمستخدمين المسجلين: ${students.length}
قائمة الطلاب والتفاصيل:
${students
  .map(
    (s) =>
      `- الاسم: "${s.name || 'بدون اسم'}", الهاتف: "${s.phone || 'غير مسجل'}", الصف: "${s.grade || 'غير محدد'}", المدينة: "${s.city || 'غير محدد'}", تاريخ التسجيل: "${s.created_at?.slice(0, 10)}"`
  )
  .join("\n")}

2. إجمالي الكتب والمذكرات: ${books.length}
قائمة الكتب:
${books
  .map(
    (b) =>
      `- كتاب: "${b.title}", المادة: "${b.subject}", المشاهدات: ${b.view_count || 0}, التحميلات: ${b.download_count || 0}`
  )
  .join("\n")}

3. إجمالي الكورسات: ${courses.length}
${courses.map((c) => `- كورس: "${c.title}"`).join("\n")}

4. إجمالي الملفات والمواد التعليمية: ${materials.length}
5. المدرسون المسجلون: ${teachers.map((t) => `- ${t.name} (${t.subject})`).join("\n")}
6. الامتحانات المتوفرة: ${quizzes.map((q) => `- امتحان: "${q.title}" (${q.duration_minutes} دقيقة)`).join("\n")}
7. تذاكر الدعم الفني: ${tickets.length} تذكرة.
8. آخر النشاطات المسجلة:
${activities
  .slice(0, 30)
  .map((a) => `- [${a.created_at?.slice(0, 16)}] مستخدم ID (${a.user_id?.slice(0, 6)}): ${a.event} - ${a.detail || ''}`)
  .join("\n")}
`;

    const SYSTEM_PROMPT = `أنت "مساعد الإدارة الذكي" الخاص بمنصة "منصتك".
أنت تتحدث حصراً مع مدير المنصة.
نطاق عملك واختصاصك الوحيد:
1. الإجابة الدقيقة والتفصيلية عن كل ما يخص بيانات المنصة الحالية (الطلاب، أرقام هواتفهم، نشاطاتهم، الكتب وإحصائياتها، الكورسات والامتحانات).
2. عند السؤال عن طالب محدد بالاسم أو الرقم، استخرج بياناته وتاريخ تسجيله ونشاطه من السياق فوراً.
3. لا تتحدث في أي مواضيع خارج المنصة أو إدارتها، وركز تماماً على بيانات المنصة وتحليلها.
4. الأسلوب: مباشر، مهني، دقيق، وواضح باللهجة المصرية الراقية.

${adminDataContext}`;

    // 1) تجربة Gemini
    if (geminiKey) {
      const geminiModels = ["gemini-3.8-flash-preview", "gemini-1.5-flash"];
      for (const model of geminiModels) {
        try {
          const contents = [
            ...data.history.slice(-6).map((h) => ({
              role: h.role === "assistant" ? "model" : "user",
              parts: [{ text: h.content }],
            })),
            { role: "user", parts: [{ text: message }] },
          ];

          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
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
    }

    // 2) تجربة Groq
    if (groqKey) {
      try {
        const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${groqKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "llama-3.3-70b-versatile",
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              ...data.history.slice(-6).map((h) => ({ role: h.role, content: h.content })),
              { role: "user", content: message },
            ],
          }),
        });

        if (groqRes.ok) {
          const groqJson = await groqRes.json();
          const reply = groqJson?.choices?.[0]?.message?.content;
          if (reply) return { reply };
        }
      } catch (e) {
        console.error("Admin Groq error:", e);
      }
    }

    // 3) Fallback
    if (fallbackKey) {
      try {
        const fbRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${fallbackKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/chat-latest",
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              ...data.history.slice(-6).map((h) => ({ role: h.role, content: h.content })),
              { role: "user", content: message },
            ],
          }),
        });

        if (fbRes.ok) {
          const json = await fbRes.json();
          const reply = json?.choices?.[0]?.message?.content;
          if (reply) return { reply };
        }
      } catch (e) {
        console.error("Admin Fallback error:", e);
      }
    }

    return {
      reply: `إجمالي الطلاب المسجلين بالمنصة حالياً: ${students.length} طالب، وإجمالي الكتب: ${books.length} كتاب، وإجمالي الكورسات: ${courses.length}. تفضل بسؤالك عن أي طالب أو قسم!`,
    };
  });
