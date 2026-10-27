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
    const images = data.imagesBase64 || [];
    const files = data.fileAttachments || [];

    const [coursesRes, booksRes, teachersRes, profileRes] =
      await Promise.all([
        supabase.from("courses").select("title, description").limit(50),
        supabase.from("books").select("title, subject").limit(100),
        supabase.from("youtube_links").select("name, subject").limit(50),
        supabase
          .from("profiles")
          .select("name, phone, role")
          .eq("id", userId)
          .maybeSingle(),
      ]);

    // الاسم الحقيقي المسجل في المنصة
    const rawName = profileRes.data?.name?.trim();
    const studentName = rawName || "يا بطل";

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

    try {
      await supabase.from("activity").insert({
        user_id: userId,
        event: "ai_chat",
        detail: `استفسار: ${message.slice(0, 100)}`,
      });
    } catch (e) {
      console.warn("Log skipped:", e);
    }

    const SYSTEM_PROMPT = `أنت "أبو العُريف" — الرفيق الدراسي الذكي لمنصة "منصتك".
اسم الشخص الذي تحدثه: "${studentName}".
ناديه دائماً باسمه المسجل ("${studentName}") في ردودك، ولا تقل له كلمة "طالب" أبداً.
أسلوبك: مصري أكاديمي، مشجع ومحفز وواضح ومنظم جداً وودود.

قواعد التنسيق الإلزامية:
1. عند كتابة الأكواد (HTML, CSS, JS, Python أو غيرها):
   - ضع الكود كاملاً في Markdown Code Block (\`\`\`html ... \`\`\`) ليتمكن المستخدم من نسخه بضغطة زر.
   - لا تخلط الشرح داخل الكود أبداً.
   - اكتب الشرح والتوضيح في قسم منفصل بعد الكود تحت عنوان: "📌 الشرح والتوضيح:".
2. في حل المسائل العلمية (رياضيات، هندسة، فيزياء، كيمياء):
   - اكتب خطوات الحل والقوانين والناتج النهائي في مربع كود أو قسم مستقل ليتمكن من نسخه.
   - اكتب التفسير النظري بعد ذلك بوضوح خطوة بخطوة.
3. بخصوص الصور:
   - أنت لا تولد صوراً.
   - إذا طلب المستخدم صورة، اقترح عليه Prompt باللغة الإنجليزية في كود بلوك لنسخه.
4. بخصوص المستندات والمرفقات:
   - حلل نصوص الـ PDF والصور والملفات المرفقة بدقة وأجب عن أسئلتها بدقة علمية.

${platformContext}`;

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

        const geminiModels = ["gemini-3.8-flash-preview", "gemini-1.5-flash"];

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

    // 3) المزود الاحتياطي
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
      reply: `أهلاً بك يا ${studentName}! جاري مراجعة طلبك من أبو العُريف، حاول مجدداً بعد ثوانٍ.`,
    };
  });
