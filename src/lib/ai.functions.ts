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

    const geminiKey = process.env["GEMINI_API_KEY"] || process.env["VITE_GEMINI_API_KEY"];
    const groqKey = process.env["GROQ_API_KEY"] || process.env["VITE_GROQ_API_KEY"];

    const message = data.message.trim();
    const images = data.imagesBase64 || [];
    const files = data.fileAttachments || [];

    // جلب بيانات الطالب ومحتوى المنصة
    const [coursesRes, booksRes, teachersRes, profileRes] = await Promise.all([
      supabase.from("courses").select("title, description").limit(50),
      supabase.from("books").select("title, subject").limit(100),
      supabase.from("youtube_links").select("name, subject").limit(50),
      supabase.from("profiles").select("name, phone, grade, city").eq("id", userId).maybeSingle(),
    ]);

    const studentName = profileRes.data?.name?.trim() || "يا بطل";

    const availableCourses = (coursesRes.data ?? []).map((c) => `- كورس: "${c.title}"`).join("\n");
    const availableBooks = (booksRes.data ?? []).map((b) => `- كتاب: "${b.title}" (${b.subject || ""})`).join("\n");
    const availableTeachers = (teachersRes.data ?? []).map((t) => `- مدرس: ${t.name} (${t.subject})`).join("\n");

    const SYSTEM_PROMPT = `أنت "أبو العُريف" — المساعد الدراسي والتعليمي الذكي لمنصة "منصتك".
اسم الشخص الذي تحدثه: "${studentName}".
ناديه باسمه الشخصي ("${studentName}") بأسلوب مصري محترم، ولا تقل له كلمة "يا طالب" أبداً.

واجباتك الأساسية:
1. حل أي مسألة علمية (رياضيات، فيزياء، كيمياء، أحياء، هندسة) بالتفصيل والخطوات المنطقية الصحيحة والقوانين والناتج النهائي الواضح.
2. عند كتابة الأكواد البرمجية (HTML, CSS, JS, Python...)، ضع الكود كاملاً في Code Block مستقل ليتمكن من نسخه، واكتب الشرح تحته في قسم منفصل.
3. الإجابة عن أي سؤال دراسي أو عام بدقة علمية كاملة وموثوقة.
4. إذا سأل عن محتوى المنصة، لديك:
الكورسات:
${availableCourses || "لا توجد حالياً"}
الكتب:
${availableBooks || "لا توجد حالياً"}
المدرسون:
${availableTeachers || "لا يوجد حالياً"}`;

    let finalPrompt = message;
    if (files.length > 0) {
      const filesContext = files
        .map((f) => `\n[ملف مرفق: ${f.name} (${f.type})]\n${f.content || ""}`)
        .join("\n---\n");
      finalPrompt = `${filesContext}\n\nسؤال المستخدم: ${message}`;
    }

    // 1) Groq السريع الذكي (openai/gpt-oss-120b)
    if (groqKey && images.length === 0) {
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
              { role: "user", content: finalPrompt },
            ],
          }),
        });

        if (groqRes.ok) {
          const resJson = await groqRes.json();
          const reply = resJson?.choices?.[0]?.message?.content;
          if (reply) return { reply };
        }
      } catch (e) {
        console.error("Groq error:", e);
      }
    }

    // 2) Gemini 3 Flash (يدعم الصور وحل المسائل المعقدة)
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
          const match = imgBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
          if (match) {
            currentParts.push({
              inline_data: { mime_type: match[1], data: match[2] },
            });
          }
        }

        contents.push({ role: "user", parts: currentParts });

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
        console.error("Gemini error:", e);
      }
    }

    return {
      reply: `أهلاً بك يا ${studentName}! أنا معك وجاهز لحل أي مسألة أو سؤال في المنهج. أرسل سؤالك وسأجيبك فوراً.`,
    };
  });
