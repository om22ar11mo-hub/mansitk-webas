import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const askAiAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        message: z.string().trim().min(1).max(20_000),
        imageBase64: z.string().optional(),
        mode: z.enum(["chat", "image"]).default("chat"),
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

    // قراءة المفاتيح بأي صيغة في بيئة العمل
    const geminiKey =
      process.env["GEMINI_API_KEY"] || process.env["VITE_GEMINI_API_KEY"];
    const groqKey =
      process.env["GROQ_API_KEY"] || process.env["VITE_GROQ_API_KEY"];
    const fallbackKey =
      process.env["LOVABLE_API_KEY"] || process.env["OPENAI_API_KEY"];

    const message = data.message.trim();
    const lowerMsg = message.toLowerCase();
    const isVision = Boolean(data.imageBase64);

    // التعرف التلقائي على طلبات توليد ورسم الصور
    const isImageRequest =
      data.mode === "image" ||
      /(ارسم|صمم|توليد|رسم|اعمل|طلع)\s+(صورة|صور|رسمة)|(generate|draw|create)\s+(an?\s+)?image/i.test(
        lowerMsg
      );

    // 1) وضع توليد وتصميم الصور (محرك Flux عالي الجودة ومجاني تماماً)
    if (isImageRequest) {
      try {
        await supabase.from("activity").insert({
          user_id: userId,
          event: "ai_image",
          detail: message.slice(0, 150),
        });

        // تنظيف النص لتركيز الوصف لمحرك الصور
        const cleanPrompt = message
          .replace(/^(ارسم|صمم|عايز صورة|اعمل صورة|draw|generate image)\s*:?/i, "")
          .trim() || message;

        const encodedPrompt = encodeURIComponent(cleanPrompt);
        const freeImageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1024&height=1024&model=flux&nologo=true&seed=${Math.floor(
          Math.random() * 1000000
        )}`;

        return {
          reply: "أبشر يا فنان! صممت لك الصورة اللي طلبتها بالظبط، شوف كدة وقولي رأيك 🎨:",
          imageUrl: freeImageUrl,
        };
      } catch (e) {
        console.error("Image generation error:", e);
        return {
          reply: "أبشر يا حبيبي، حصل ضغط بسيط أثناء معالجة الصورة، جرب تاني ومن عيوني!",
        };
      }
    }

    // 2) جلب محتويات المنصة لتغذية الـ AI
    const [coursesRes, booksRes, teachersRes, materialsRes, profileRes] =
      await Promise.all([
        supabase.from("courses").select("title, description").limit(50),
        supabase.from("books").select("title, subject").limit(100),
        supabase.from("youtube_links").select("name, subject").limit(50),
        supabase.from("materials").select("title").limit(50),
        supabase
          .from("profiles")
          .select("name, phone")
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
      .map((t) => `- مدرس: ${t.name} (مادة: ${t.subject})`)
      .join("\n");
    const availableFiles = (materialsRes.data ?? [])
      .map((m) => `- ملف: "${m.title}"`)
      .join("\n");

    const platformContext = `
محتويات منصتك التعليمية المتوفرة حالياً:
المدرسون المسجلون:
${availableTeachers || "لا يوجد مدرسون حالياً"}

الكورسات المتوفرة:
${availableCourses || "لا توجد كورسات حالياً"}

الكتب والمذكرات المتوفرة:
${availableBooks || "لا توجد كتب حالياً"}

الملفات الإضافية:
${availableFiles || "لا توجد ملفات حالياً"}
`;

    // 3) تصنيف السؤال وتسجيل النشاط
    let queryType = "كلام عام واستفسارات";
    if (
      lowerMsg.includes("حل") ||
      lowerMsg.includes("مسألة") ||
      lowerMsg.includes("معادلة") ||
      isVision
    ) {
      queryType = "حل مسائل وتمارين";
    } else if (
      lowerMsg.includes("لخص") ||
      lowerMsg.includes("شرح") ||
      lowerMsg.includes("درس")
    ) {
      queryType = "شرح وتلخيص دروس";
    } else if (
      lowerMsg.includes("كود") ||
      lowerMsg.includes("برمجة") ||
      lowerMsg.includes("code")
    ) {
      queryType = "أكواد وبرمجة";
    } else if (
      lowerMsg.includes("كتاب") ||
      lowerMsg.includes("كورس") ||
      lowerMsg.includes("مذكرة")
    ) {
      queryType = "استفسار عن محتوى المنصة";
    }

    try {
      await supabase.from("activity").insert({
        user_id: userId,
        event: "ai_chat",
        detail: `[${queryType}]: ${message.slice(0, 120)}`,
      });

      // التحقق من الكتب غير المتوفرة لإبلاغ الإدارة
      const isAskingBook =
        lowerMsg.includes("كتاب") ||
        lowerMsg.includes("مذكرة") ||
        lowerMsg.includes("ملخص");
      if (isAskingBook) {
        const queryWords = lowerMsg
          .split(/\s+/)
          .filter(
            (w) =>
              w.length > 2 &&
              !["كتاب", "مذكرة", "عايز", "عاوز", "فين"].includes(w)
          );
        const allBooks = booksRes.data ?? [];
        const hasSimilarBook = allBooks.some((b) => {
          const titleLower = (b.title || "").toLowerCase();
          return queryWords.some((word) => titleLower.includes(word));
        });

        if (!hasSimilarBook) {
          await supabase.from("direct_messages").insert({
            student_id: userId,
            sender_id: userId,
            from_admin: false,
            text: `📢 [طلب كتاب غير متوفر]: الطالب "${studentName}" (${studentPhone}) طلب: "${message}".`,
          });
        }
      }
    } catch (err) {
      console.warn("Activity logging skipped:", err);
    }

    const SYSTEM_PROMPT = `أنت "المساعد الذكي لمنصتك" — رفيق دراسي حقيقي وخبير لطلاب منصة "منصتك".
اسم الطالب: "${studentName}".
أسلوبك:
- أسلوب مصري مهذب وودود ومشجع ("يا بطل"، "من عيوني"، "هظبطهالك في ثواني").
- إذا سأل الطالب بالفصحى أو بالإنجليزية، ترد بنفس لغته.
- تعرف كل ما يوجد على المنصة:
${platformContext}

قاعدة هامة عند السؤال عن الكتب:
1. إذا وجد كتاب مشابه، اقترحه بلطف.
2. إذا لم تجد أي كتاب مشابه، وضح له أن الكتاب غير متوفر حالياً وتم إبلاغ الإدارة لتوفيره فوراً.`;

    // 4) المحاولة الأولى: Google Gemini (بالموديل الفعال gemini-3-flash-preview)
    if (geminiKey) {
      try {
        const contents: any[] = [];
        for (const h of (data.history || []).slice(-6)) {
          contents.push({
            role: h.role === "assistant" ? "model" : "user",
            parts: [{ text: h.content }],
          });
        }

        const currentParts: any[] = [{ text: message }];

        if (isVision && data.imageBase64) {
          const match = data.imageBase64.match(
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

        contents.push({
          role: "user",
          parts: currentParts,
        });

        // الموديلات الفعالة بالترتيب
        const geminiModels = ["gemini-3-flash-preview", "gemini-3.8-flash"];
        for (const model of geminiModels) {
          try {
            const geminiRes = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  system_instruction: {
                    parts: [{ text: SYSTEM_PROMPT }],
                  },
                  contents,
                }),
              }
            );

            if (geminiRes.ok) {
              const resJson = await geminiRes.json();
              const reply = resJson?.candidates?.[0]?.content?.parts?.[0]?.text;
              if (reply) return { reply };
            }
          } catch {
            // تجربة الموديل التالي
          }
        }
      } catch (geminiError) {
        console.error("Gemini failed, switching to Groq:", geminiError);
      }
    }

    // 5) المحاولة الثانية: Groq الفائق السرعة بموديل openai/gpt-oss-120b
    if (groqKey) {
      try {
        const groqMessages = [
          { role: "system", content: SYSTEM_PROMPT },
          ...(data.history || []).slice(-6).map((h) => ({
            role: h.role,
            content: h.content,
          })),
          { role: "user", content: message },
        ];

        const groqModels = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"];

        for (const model of groqModels) {
          try {
            const groqRes = await fetch(
              "https://api.groq.com/openai/v1/chat/completions",
              {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${groqKey}`,
                  "Content-Type": "application/json",
                  "User-Agent": "Mozilla/5.0",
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
            // تجربة الموديل البديل
          }
        }
      } catch (groqError) {
        console.error("Groq failed:", groqError);
      }
    }

    // 6) خيار بديل أخير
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
                { role: "user", content: message },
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
      reply:
        "أبشر يا غالي! جاري ربط المساعد الذكي، اتأكد من صحة المفاتيح وهيرد عليك فوراً.",
    };
  });
