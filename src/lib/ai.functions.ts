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

    const geminiKey =
      process.env["GEMINI_API_KEY"] || process.env["VITE_GEMINI_API_KEY"];
    const groqKey =
      process.env["GROQ_API_KEY"] || process.env["VITE_GROQ_API_KEY"];
    const fallbackKey =
      process.env["LOVABLE_API_KEY"] || process.env["OPENAI_API_KEY"];

    const message = data.message.trim();
    const lowerMsg = message.toLowerCase();
    const isVision = Boolean(data.imageBase64);

    const isImageRequest =
      data.mode === "image" ||
      /(ارسم|صمم|توليد|رسم|اعمل|هات|طلع)\s+(صورة|صور|رسمة)|(generate|draw|create)\s+(an?\s+)?image/i.test(
        lowerMsg
      );

    // 1) توليد الصور عبر Google Gemini الرسمي
    if (isImageRequest) {
      if (!geminiKey) {
        return {
          reply:
            "توليد الصور عبر Gemini يحتاج إضافة GEMINI_API_KEY في إعدادات البيئة (Secrets).",
        };
      }

      try {
        await supabase.from("activity").insert({
          user_id: userId,
          event: "ai_image",
          detail: message.slice(0, 150),
        });

        const imagePrompt = `High quality, detailed, realistic illustration matching this exact user description: "${message}". Avoid generic artifacts. Return an image.`;

        const imageModels = [
          "gemini-3.1-flash-image",
          "gemini-3-pro-image",
          "gemini-2.5-flash-image",
        ];

        for (const model of imageModels) {
          try {
            const geminiImgRes = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  contents: [
                    {
                      role: "user",
                      parts: [{ text: imagePrompt }],
                    },
                  ],
                  generationConfig: {
                    responseModalities: ["TEXT", "IMAGE"],
                  },
                }),
              }
            );

            if (!geminiImgRes.ok) continue;

            const resJson = await geminiImgRes.json();
            const parts = resJson?.candidates?.[0]?.content?.parts ?? [];

            // استخراج بيانات الصورة المرجعة
            const imgPart = parts.find(
              (p: any) => p.inlineData || p.inline_data
            );
            const inlineData = imgPart?.inlineData ?? imgPart?.inline_data;

            if (inlineData?.data) {
              const mime = inlineData.mimeType || inlineData.mime_type || "image/png";
              return {
                reply: "أبشر يا فنان! صممت لك الصورة بدقة عبر Gemini حسب طلبك بالضبط 🎨:",
                imageUrl: `data:${mime};base64,${inlineData.data}`,
              };
            }
          } catch (modelErr) {
            console.error(`Gemini image model ${model} error:`, modelErr);
          }
        }

        return {
          reply:
            "حاولت توليد الصورة عبر Gemini لكن لم أحصل على ملف الصورة المطلوب، تأكد من تفعيل صلاحية توليد الصور على مفتاحك.",
        };
      } catch (e) {
        console.error("Gemini image generation fatal error:", e);
        return {
          reply: "حصل خطأ أثناء معالجة الصورة عبر Gemini، جرب مرة ثانية.",
        };
      }
    }

    // 2) جلب سياق المنصة للشات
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
محتويات المنصة:
المدرسون: ${availableTeachers || "لا يوجد"}
الكورسات: ${availableCourses || "لا توجد"}
الكتب: ${availableBooks || "لا توجد"}
الملفات: ${availableFiles || "لا توجد"}
`;

    // 3) تصنيف وتوثيق النشاط
    let queryType = "استفسارات عامة";
    if (lowerMsg.includes("حل") || lowerMsg.includes("مسألة") || isVision) {
      queryType = "حل مسائل وتمارين";
    } else if (lowerMsg.includes("لخص") || lowerMsg.includes("شرح")) {
      queryType = "شرح وتلخيص";
    } else if (lowerMsg.includes("كود") || lowerMsg.includes("برمجة")) {
      queryType = "برمجة";
    }

    try {
      await supabase.from("activity").insert({
        user_id: userId,
        event: "ai_chat",
        detail: `[${queryType}]: ${message.slice(0, 120)}`,
      });

      if (lowerMsg.includes("كتاب") || lowerMsg.includes("مذكرة")) {
        const queryWords = lowerMsg
          .split(/\s+/)
          .filter((w) => w.length > 2 && !["كتاب", "مذكرة", "عايز"].includes(w));
        const allBooks = booksRes.data ?? [];
        const hasSimilar = allBooks.some((b) =>
          queryWords.some((word) => (b.title || "").toLowerCase().includes(word))
        );

        if (!hasSimilar) {
          await supabase.from("direct_messages").insert({
            student_id: userId,
            sender_id: userId,
            from_admin: false,
            text: `📢 [طلب كتاب غير متوفر]: الطالب "${studentName}" (${studentPhone}) طلب: "${message}".`,
          });
        }
      }
    } catch (err) {
      console.warn("Activity log skipped:", err);
    }

    const SYSTEM_PROMPT = `أنت "المساعد الذكي لمنصتك" — رفيق دراسي لطلاب منصة "منصتك".
اسم الطالب: "${studentName}".
أسلوبك: مصري ودود ("يا بطل"، "من عيوني"). إذا سأل بالفصحى أو الإنجليزية، ترد بلغته.
محتويات المنصة:
${platformContext}`;

    // 4) شات Gemini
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

        contents.push({ role: "user", parts: currentParts });

        const geminiChatModels = ["gemini-3-flash-preview", "gemini-3.8-flash"];
        for (const model of geminiChatModels) {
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

    // 5) شات Groq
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
            continue;
          }
        }
      } catch (groqErr) {
        console.error("Groq chat error:", groqErr);
      }
    }

    // 6) خيار احتياطي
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
