import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const askAiAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        message: z.string().trim().min(1).max(100_000),
        imagesBase64: z.array(z.string()).optional().default([]),
        fileAttachments: z
          .array(
            z.object({
              name: z.string(),
              type: z.string(),
              content: z.string().optional(),
            })
          )
          .optional()
          .default([]),
        history: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string().max(20_000),
            })
          )
          .max(20)
          .optional()
          .default([]),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const geminiKey =
      process.env["GEMINI_API_KEY"] || process.env["VITE_GEMINI_API_KEY"];
    const groqKey =
      process.env["GROQ_API_KEY"] || process.env["VITE_GROQ_API_KEY"];
    const fallbackKey =
      process.env["LOVABLE_API_KEY"] || process.env["OPENAI_API_KEY"];

    const message = data.message.trim();
    const lowerMsg = message.toLowerCase();
    const images = data.imagesBase64 || [];
    const files = data.fileAttachments || [];

    // سياق المنصة
    const [coursesRes, booksRes, teachersRes, materialsRes, profileRes] =
      await Promise.all([
        supabase.from("courses").select("title, description").limit(50),
        supabase.from("books").select("title, subject").limit(100),
        supabase.from("youtube_links").select("name, subject").limit(50),
        supabase.from("materials").select("title").limit(50),
        supabase
          .from("profiles")
          .select("name, phone, role")
          .eq("id", userId)
          .maybeSingle(),
      ]);

    const studentName = profileRes.data?.name || "طالب";
    const studentPhone = profileRes.data?.phone || "غير مسجل";

    const availableCourses = (coursesRes.data ?? [])
      .map((c) => `- كورس: "${c.title}"`)
      .join("\n");
    const availableBooks = (booksRes.data ?? [])
      .map((b) => `- كتاب: "${b.title}" (${b.subject || ""})`)
      .join("\n");
    const availableTeachers = (teachersRes.data ?? [])
      .map((t) => `- مدرس: ${t.name} (${t.subject})`)
      .join("\n");

    const platformContext = `
محتويات المنصة:
المدرسون: ${availableTeachers || "لا يوجد"}
الكورسات: ${availableCourses || "لا توجد"}
الكتب: ${availableBooks || "لا توجد"}
`;

    // توثيق النشاط
    try {
      await supabase.from("activity").insert({
        user_id: userId,
        event: "ai_chat",
        detail: `استفسار: ${message.slice(0, 100)}`,
      });
    } catch (e) {
      console.warn("Log skipped:", e);
    }

    // إعداد الـ System Prompt
    const SYSTEM_PROMPT = `أنت "ابو العريف" — الرفيق الدراسي الذكي لمنصة "منصتك".
اسم الطالب: "${studentName}".
أسلوبك: مصري أكاديمي، مشجع وواضح ومنظم جداً.

قواعد تنسيق الردود الإلزامية:
1. عند كتابة الأكواد (HTML, CSS, JS, Python أو غيرها):
   - ضع الكود أولاً كاملاً في Markdown Code Block (\`\`\`html ... \`\`\`) ليتمكن المستخدم من نسخه بضغطة زر.
   - لا تخلط الشرح داخل الكود أبداً.
   - اكتب الشرح والتوضيح في قسم منفصل بعد الكود تحت عنوان: "📌 الشرح والتوضيح:".
   - اثناء حل المسائل والقوانين يكون برده المساله محلوله في مربع قابل للنسخ وبعد كده الشرح يكون تحتيها
2. في حل المسائل العلمية (رياضيات، فيزياء، كيمياء):
   - اكتب القانون والمعطيات أولاً.
   - خطوات الحل خطوة بخطوة بالترتيب.
   - النتيجة النهائية واضحة في مربع أو سطر مستقل.
3. بخصوص الصور:
   - أنت لا ترسم ولا تولد صوراً كملفات صور.
   - إذا طُلب منك تصميم صورة، اقترح على الطالب Prompt إنجليزي دقيق واحترافي لنسخه واستخدامه في أدوات التوليد.
4. بخصوص المستندات والمرفقات:
   - حلل ملفات الـ PDF والصور والفيديوهات المرفقة واشرحها ولخصها بتفصيل وافٍ.

${platformContext}`;

    // إعداد نص الملفات إن وجدت
    let finalPrompt = message;
    if (files.length > 0) {
      const filesContext = files
        .map((f) => `\n[مرفق ملف: ${f.name} (${f.type})]\n${f.content || ""}`)
        .join("\n---\n");
      finalPrompt = `${filesContext}\n\nسؤال المستخدم: ${message}`;
    }

    // 1) تجربة Gemini
    if (geminiKey) {
      try {
        const contents: any[] = [];
        for (const h of (data.history || []).slice(-6)) {
          contents.push({
            role: h.role === "assistant" ? "model" : "user",
            parts: [{ text: h.content }],
          });
        }

        const currentParts: any[] = [{ text: finalPrompt }];
        for (const imgBase64 of images) {
          const match = imgBase64.match(
            /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/
          );
          if (match) {
            currentParts.push({
              inline_data: {
                mime_type: match[1],
                data: match[2],
              },
            });
          }
        }

        contents.push({ role: "user", parts: currentParts });

        const geminiModels = ["gemini-3-flash-preview", "gemini-1.5-flash"];
        for (const model of geminiModels) {
          try {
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
          } catch {
            continue;
          }
        }
      } catch (geminiErr) {
        console.error("Gemini chat error:", geminiErr);
      }
    }

    // 2) تجربة Groq
    if (groqKey) {
      try {
        const groqMessages = [
          { role: "system", content: SYSTEM_PROMPT },
          ...(data.history || []).slice(-6).map((h) => ({
            role: h.role,
            content: h.content,
          })),
          { role: "user", content: finalPrompt },
        ];

        const groqModels = ["openai/gpt-oss-120b", "llama-3.3-70b-versatile"];
        for (const model of groqModels) {
          try {
            const groqRes = await fetch(
              "https://api.groq.com/openai/v1/chat/completions",
              {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${groqKey}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  model,
                  messages: groqMessages,
                }),
              }
            );

            if (groqRes.ok) {
              const groqJson = await groqRes.json();
              const reply = groqJson?.choices?.[0]?.message?.content;
              if (reply) return { reply };
            }
          } catch {
            continue;
          }
        }
      } catch (groqErr) {
        console.error("Groq chat error:", groqErr);
      }
    }

    // 3) الاحتياطي
    if (fallbackKey) {
      try {
        const fallbackRes = await fetch(
          "https://ai.gateway.lovable.dev/v1/chat/completions",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${fallbackKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: "openai/chat-latest",
              messages: [
                { role: "system", content: SYSTEM_PROMPT },
                ...(data.history || []).slice(-6).map((h) => ({
                  role: h.role,
                  content: h.content,
                })),
                { role: "user", content: finalPrompt },
              ],
            }),
          }
        );

        if (fallbackRes.ok) {
          const json = await fallbackRes.json();
          const reply = json.choices?.[0]?.message?.content;
          if (reply) return { reply };
        }
      } catch (fbErr) {
        console.error("Fallback error:", fbErr);
      }
    }

    return {
      reply: "أهلاً بك يا غالي! جاري مراجعة المشكله ، حاول بعد قليل.",
    };
  });
