import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const askAdminAiAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        message: z.string().trim().min(1).max(20_000),
        history: z
          .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20_000) }))
          .max(30)
          .optional()
          .default([]),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // التحقق من صلاحيات الأدمن
    const { data: roleCheck } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();

    if (!roleCheck) throw new Error("غير مصرح لك بالوصول لمساعد الإدارة");

    const geminiKey = process.env["GEMINI_API_KEY"];
    const groqKey = process.env["GROQ_API_KEY"];

    const message = data.message.trim();

    // جلب كافة بيانات المنصة الحية دفعة واحدة
    const [profilesRes, booksRes, coursesRes, activityRes, dmsRes] = await Promise.all([
      supabase.from("profiles").select("id, name, phone, grade, city, created_at").limit(200),
      supabase.from("books").select("id, title, subject, view_count, download_count").limit(100),
      supabase.from("courses").select("id, title").limit(50),
      supabase.from("activity").select("user_id, event, detail, created_at").order("created_at", { ascending: false }).limit(60),
      supabase.from("direct_messages").select("id, student_id, from_admin, text, read_at, created_at").order("created_at", { ascending: false }).limit(40),
    ]);

    const students = profilesRes.data || [];
    const books = booksRes.data || [];
    const activities = activityRes.data || [];
    const dms = dmsRes.data || [];

    const studentMap = new Map(students.map((s) => [s.id, s.name || "طالب"]));
    const unreadDms = dms.filter((m) => !m.from_admin && !m.read_at);
    const aiUsageActivities = activities.filter((a) => a.event === "ai_chat" || a.event === "ai_image");

    const platformContext = `
بيانات منصة "منصتك" الحالية:
- عدد الطلاب الكلي: ${students.length} طالب.
- قائمة الطلاب الأخيرة:
${students.slice(0, 50).map((s) => `* ${s.name || "بدون اسم"} | هاتف: ${s.phone || "لا يوجد"} | الصف: ${s.grade || "غير محدد"} | المحافظة: ${s.city || "غير محدد"}`).join("\n")}

- عدد الكتب: ${books.length} كتاب.
${books.slice(0, 30).map((b) => `* كتاب: ${b.title} (${b.subject || ""}) | تحميلات: ${b.download_count || 0}`).join("\n")}

- رسائل الطلاب الواردة الجديدة (غير مقروءة: ${unreadDms.length}):
${unreadDms.map((m) => `* من ${studentMap.get(m.student_id) || "طالب"}: "${m.text}"`).join("\n") || "لا توجد رسائل جديدة"}

- نشاط استخدام الذكاء الاصطناعي الأخير (${aiUsageActivities.length} عمليات):
${aiUsageActivities.slice(0, 25).map((a) => `* [${a.created_at?.slice(0, 16)}] ${studentMap.get(a.user_id || "") || "مستخدم"}: ${a.detail || a.event}`).join("\n") || "لا توجد عمليات مسجلة حديثاً"}
`;

    const SYSTEM_PROMPT = `أنت المساعد الإداري الذكي لمنصة "منصتك"، وتتحدث مع مدير المنصة عمر مصطفى.
لديك إمكانية الوصول الكامل لبيانات الطلاب، الكتب، الرسائل، واستخدامات الذكاء الاصطناعي في المنصة أدناه.
أجب بدقة بالغة عن اللي المدير بيسأل عنه بالظبط.
لو السؤال عام (إحصائيات، أعداد، توزيعات) ابعت أرقام مجمّعة من غير أرقام تليفونات ولا نصوص رسائل.
ولو المدير طلب صراحة أرقام تليفونات أو تفاصيل طالب معيّن، ابعتله اللي طلبه بالظبط من البيانات اللي تحت.
ممنوع منعاً باتاً استخدام النجوم (**) نهائياً في النصوص.
اكتب بلغة مصرية ودودة ومباشرة دون لف أو دوران.

${platformContext}`;

    const sanitize = (t: string) => t.replace(/\*{1,3}/g, "").replace(/#{1,6}\s?/g, "").trim();

    // 1) تجربة Groq السريع بنموذج فعال
    if (groqKey) {
      try {
        const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${groqKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "openai/gpt-oss-120b",
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              ...(data.history || []).slice(-6).map((h) => ({ role: h.role, content: h.content })),
              { role: "user", content: message },
            ],
            temperature: 0.5,
          }),
        });

        if (groqRes.ok) {
          const json = await groqRes.json();
          const reply = json?.choices?.[0]?.message?.content;
          if (reply) return { reply: sanitize(reply) };
        }
      } catch (err) {
        console.warn("Groq admin error:", err);
      }
    }

    // 2) تجربة Google Gemini بالنماذج النشطة حالياً
    if (geminiKey) {
      const activeGeminiModels = ["gemini-3-flash-preview", "gemini-flash-lite-latest"];
      for (const model of activeGeminiModels) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
                contents: [{ role: "user", parts: [{ text: message }] }],
              }),
            }
          );

          if (res.ok) {
            const json = await res.json();
            const reply = json?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (reply) return { reply: sanitize(reply) };
          }
        } catch (err) {
          console.warn(`Gemini admin error with ${model}:`, err);
        }
      }
    }

    return {
      reply: "يا عمر، تم استلام طلبك ولكن حدث ضغط في استجابة مزود الذكاء الاصطناعي. أعد المحاولة وسأوافيك فوراً ببيانات المنصة.",
    };
  });
