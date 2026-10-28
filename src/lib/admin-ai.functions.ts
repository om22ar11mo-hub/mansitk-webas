import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const askAdminAiAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        message: z.string().trim().min(1).max(100_000),
        history: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string().max(20_000),
            })
          )
          .max(30)
          .optional()
          .default([]),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // التحقق من صلاحية المشرف
    const { data: roleCheck } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();

    if (!roleCheck) {
      return { reply: "عذراً، هذا المساعد متاح حصرياً لإدارة المنصة." };
    }

    const geminiKey = process.env["GEMINI_API_KEY"] || process.env["VITE_GEMINI_API_KEY"];
    const groqKey = process.env["GROQ_API_KEY"] || process.env["VITE_GROQ_API_KEY"];

    const message = data.message.trim();

    // إذا أصدر المدير توجيهاً لتعديل طريقة رد الـ AI للطلاب، نحفظه في قاعدة البيانات فوراً
    if (
      message.includes("توجيه") ||
      message.includes("خلي الـ ai") ||
      message.includes("خليك ترد") ||
      message.includes("رد على الطالب") ||
      message.includes("غير أسلوب")
    ) {
      try {
        await supabase.from("activity").insert({
          user_id: userId,
          event: "ai_system_directive",
          detail: message,
        });
      } catch (err) {
        console.warn("Could not save directive:", err);
      }
    }

    // جلب بيانات المنصة الشاملة الحية
    const [
      profilesRes,
      booksRes,
      coursesRes,
      materialsRes,
      activityRes,
      ticketsRes,
      quizzesRes,
      dmsRes,
    ] = await Promise.all([
      supabase.from("profiles").select("id, name, phone, grade, city, created_at").limit(300),
      supabase.from("books").select("id, title, subject, view_count, download_count, created_at").limit(200),
      supabase.from("courses").select("id, title, description, created_at").limit(100),
      supabase.from("materials").select("id, title, course_id, created_at").limit(100),
      supabase.from("activity").select("user_id, event, detail, created_at").order("created_at", { ascending: false }).limit(60),
      supabase.from("support_tickets").select("id, student_name, subject, message, status, admin_reply, created_at").limit(50),
      supabase.from("quizzes").select("id, title, duration_minutes").limit(50),
      supabase.from("direct_messages").select("id, student_id, from_admin, text, read_at, created_at").order("created_at", { ascending: false }).limit(60),
    ]);

    const students = profilesRes.data || [];
    const books = booksRes.data || [];
    const courses = coursesRes.data || [];
    const activities = activityRes.data || [];
    const tickets = ticketsRes.data || [];
    const quizzes = quizzesRes.data || [];
    const recentDms = dmsRes.data || [];

    const studentMap = new Map(students.map((s) => [s.id, s.name || "طالب"]));
    const unreadDmsCount = recentDms.filter((m) => !m.from_admin && !m.read_at).length;

    const adminDataContext = `
📊 بيانات منصة "منصتك" الحالية:
1. إجمالي الطلاب المسجلين (${students.length} طالب):
${students
  .slice(0, 150)
  .map(
    (s) =>
      `- طالب: "${s.name || 'بدون اسم'}" | هاتف: "${s.phone || 'غير مسجل'}" | صف: "${s.grade || 'غير محدد'}" | مدينة: "${s.city || 'غير محدد'}" | تسجيل: "${s.created_at?.slice(0, 10)}"`
  )
  .join("\n")}

2. إجمالي الكتب (${books.length} كتاب):
${books
  .map(
    (b) =>
      `- كتاب: "${b.title}" | مادة: "${b.subject || ''}" | مشاهدات: ${b.view_count || 0} | تحميلات: ${b.download_count || 0}`
  )
  .join("\n")}

3. الكورسات (${courses.length}) والامتحانات (${quizzes.length}):
${courses.map((c) => `- كورس: "${c.title}"`).join("\n")}
${quizzes.map((q) => `- امتحان: "${q.title}"`).join("\n")}

4. رسايل الطلاب الأخيرة والواردة للإدارة (غير مقروءة حالياً: ${unreadDmsCount}):
${recentDms
  .slice(0, 30)
  .map(
    (m) =>
      `- [${m.created_at?.slice(0, 16)}] من: "${m.from_admin ? 'الإدارة' : studentMap.get(m.student_id) || 'طالب'}" | نص: "${m.text}" | الحالة: ${m.read_at ? 'تمت القراءة' : '🔴 جديدة لم تُقرأ'}`
  )
  .join("\n")}

5. آخر نشاطات الطلاب بالمنصة:
${activities
  .slice(0, 30)
  .map(
    (a) =>
      `- [${a.created_at?.slice(0, 16)}] طالب (${studentMap.get(a.user_id || '') || a.user_id?.slice(0, 6) || 'زائر'}): ${a.event} - ${a.detail || ''}`
  )
  .join("\n")}

6. تذاكر الدعم (${tickets.length}):
${tickets.slice(0, 20).map((t) => `- [${t.status}] ${t.student_name}: "${t.subject}" - ${t.message}`).join("\n")}
`;

    const SYSTEM_PROMPT = `أنت "مساعد الإدارة الذكي الشامل والمتميز" لمنصة "منصتك".
تتحدث مباشرة وبصلاحيات مطلقة مع مدير المنصة.
أنت متعدد المهام وملم بكافة التفاصيل داخل المنصة وخارجها:
1. شؤون المنصة الداخلية:
   - لديك قاعدة بيانات المنصة الحية في السياق أدناه (الطلاب، أرقام هواتفهم، تواريخ تسجيلهم، من أرسل رسائل، من دخل مؤخراً، الكتب، الكورسات، الشكاوى).
   - تجيب بدقة بالغة وبأرقام وأسماء وتفاصيل واضحة عن أي طالب أو نشاط أو طلبات كتب أو رسائل واردة.
2. الثقافة والكتب والمناهج خارج المنصة:
   - لديك دراية واسعة بالكتب الخارجية والمناهج والمذكرات التعليمية في مصر والعالم العربي (مثل سلاح التلميذ، الامتحان، الأضواء، المعاصر، نيوتن، كتب الوزارة، المراجع).
   - إذا سألك المدير عن كتاب خارج المنصة أو يبحث عنه أو كيف يوفره أو تفاصيله ومحتواه، ابحث وقدم له إجابة وافية مع نصائح عملية لتوفيره لطلابه.
3. التفكير الإداري والتحليل:
   - قدم نصائح وتحليلات إدارية ذكية، واكتشف أي طلبات غير معتادة أو ثغرات، بدون ردود معلبة أو اختصار مخل.
   - أسلوبك: محترم، عملي، دقيق، وواضح باللهجة المصرية الراقية.

${adminDataContext}`;

    // 1) Groq السريع الذكي (openai/gpt-oss-120b)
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
              ...(data.history || []).slice(-8).map((h) => ({ role: h.role, content: h.content })),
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

    // 2) Gemini 3 Flash المتقدم (gemini-3-flash-preview)
    if (geminiKey) {
      try {
        const contents = [
          ...data.history.slice(-8).map((h) => ({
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
      reply: `مرحباً يا فندم! يتوفر لدينا في المنصة حالياً ${students.length} طالب مسجل، و${books.length} كتاب، و${courses.length} كورس، بالإضافة إلى ${unreadDmsCount} رسالة غير مقروءة من الطلاب. تفضل بسؤالك عن أي قسم أو طالب أو كتاب وسأفيدك فوراً في خطا.`,
    };
  });
