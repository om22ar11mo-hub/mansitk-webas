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

    const geminiKey = process.env["GEMINI_API_KEY"];
    const groqKey = process.env["GROQ_API_KEY"];
    const fallbackKey = process.env["LOVABLE_API_KEY"] || process.env["OPENAI_API_KEY"];

    const message = data.message.trim();

    // جلب بيانات المنصة الحية
    const [profilesRes, coursesRes, ticketsRes, activityRes] = await Promise.all([
      supabase.from("profiles").select("id, name, phone, role, created_at").limit(200),
      supabase.from("courses").select("id, title").limit(50),
      supabase.from("support_tickets").select("id, subject, status").limit(50),
      supabase.from("activity").select("user_id, event, detail, created_at").order("created_at", { ascending: false }).limit(60),
    ]);

    const students = profilesRes.data || [];
    const activities = activityRes.data || [];

    const adminDataContext = `
قاعدة بيانات المنصة الحالية:
إجمالي المستخدمين المسجلين: ${students.length}
قائمة المستخدمين والطلاب:
${students.map((s) => `- الاسم: "${s.name}", الهاتف: "${s.phone || 'غير مسجل'}", الدور: "${s.role}", تاريخ التسجيل: "${s.created_at?.slice(0, 10)}"`).join("\n")}

آخر النشاطات على المنصة:
${activities.slice(0, 25).map((a) => `- حدث: ${a.event} (${a.detail || ''}) في ${a.created_at?.slice(0, 16)}`).join("\n")}

إجمالي التذاكر: ${(ticketsRes.data || []).length}
`;

    const SYSTEM_PROMPT = `أنت "مساعد الإدارة الذكي" الخاص بمنصة "منصتك".
أنت تتحدث حصراً مع مدير المنصة.
صلاحياتك:
1. الإجابة بدقة عن بيانات أي طالب بمجرد ذكر اسمه أو رقمه، بالاعتماد على البيانات المتوفرة في السياق.
2. تلخيص نشاط المنصة والتذاكر والمستخدمين.
3. الأسلوب: مباشر، مهني، دقيق، وسريع، باللهجة المصرية الراقية.

${adminDataContext}`;

    // 1) تجربة Gemini
    if (geminiKey) {
      const geminiModels = ["gemini-3-flash-preview", "gemini-1.5-flash"];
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

    // 3) الاحتياطي
    if (fallbackKey) {
      try {
        const fallbackRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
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

        if (fallbackRes.ok) {
          const json = await fallbackRes.json();
          const reply = json.choices?.[0]?.message?.content;
          if (reply) return { reply };
        }
      } catch (fbErr) {
        console.error("Admin fallback error:", fbErr);
      }
    }

    return {
      reply: "تعذر الاتصال بخدمات الذكاء الاصطناعي حالياً، تأكد من إعداد المفاتيح بشكل سليم.",
    };
  });
