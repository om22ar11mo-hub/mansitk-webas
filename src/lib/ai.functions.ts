import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const askAiAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: unknown) =>
      z
        .object({
          message: z.string().min(1),
          imageBase64: z.string().optional(),
          mode: z.enum(["chat", "image"]).default("chat"),
          history: z
            .array(
              z.object({
                role: z.enum(["user", "assistant"]),
                content: z.string(),
              })
            )
            .optional()
            .default([]),
        })
        .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // مفاتيح الـ API من بيئة العمل
    const geminiKey = process.env["GEMINI_API_KEY"];
    const groqKey = process.env["GROQ_API_KEY"];
    const fallbackKey = process.env["LOVABLE_API_KEY"] || process.env["OPENAI_API_KEY"];

    // 1) جلب محتويات المنصة لتغذية الـ AI
    const [coursesRes, booksRes, teachersRes, materialsRes, profileRes] = await Promise.all([
      supabase.from("courses").select("title, description").limit(50),
      supabase.from("books").select("title, subject").limit(100),
      supabase.from("youtube_links").select("name, subject").limit(50),
      supabase.from("materials").select("title").limit(50),
      supabase.from("profiles").select("name, phone").eq("id", userId).maybeSingle(),
    ]);

    const studentName = profileRes.data?.name || "طالب";
    const studentPhone = profileRes.data?.phone || "غير مسجل";

    const availableCourses = (coursesRes.data ?? []).map((c) => `- كورس: "${c.title}"`).join("\n");
    const availableBooks = (booksRes.data ?? []).map((b) => `- كتاب: "${b.title}" (${b.subject || ""})`).join("\n");
    const availableTeachers = (teachersRes.data ?? []).map((t) => `- مدرس: ${t.name} (مادة: ${t.subject})`).join("\n");
    const availableFiles = (materialsRes.data ?? []).map((m) => `- ملف: "${m.title}"`).join("\n");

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

    // 2) وضع توليد وتصميم الصور (مجاني فوراً بدون قيود)
    // 2) توليد الصور باستخدام Gemini Nano Banana
if (data.mode === "image") {
  try {
    if (!geminiKey) {
      return {
        reply: "معلش يا معلم، خدمة توليد الصور مش متظبطة حاليًا. محتاجين نراجع إعدادات الخادم.",
      };
    }

    await supabase.from("activity").insert({
      user_id: userId,
      event: "ai_image",
      detail: data.message.slice(0, 150),
    });

    const imageRes = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiKey,
        },
        body: JSON.stringify({
          model: "gemini-nano-banana-2.1",
          input: [
            {
              type: "text",
              text: data.message.trim(),
            },
          ],
          response_format: {
            type: "image",
            mime_type: "image/jpeg",
            aspect_ratio: "1:1",
            image_size: "1K",
          },
        }),
      }
    );

    const imageJson = await imageRes.json();

    if (!imageRes.ok) {
      console.error("Gemini image API error:", imageJson);

      return {
        reply: "معلش يا فنان، مقدرتش أطلّع الصورة المرة دي. جرّب تاني بعد شوية.",
      };
    }

    const imageData = imageJson?.output_image?.data;

    if (
      typeof imageData !== "string" ||
      imageData.length === 0
    ) {
      console.error("Gemini returned no image:", imageJson);

      return {
        reply: "يا معلم، خدمة الصور مرجّعتش صورة المرة دي. جرّب تاني.",
      };
    }

    const mimeType =
      imageJson?.output_image?.mime_type || "image/jpeg";

    return {
      reply: "اتفضل يا فنان، دي الصورة اللي طلبتها. شوفها وقولي رأيك!",
      imageUrl: `data:${mimeType};base64,${imageData}`,
    };
  } catch (error) {
    console.error("Gemini image generation error:", error);

    return {
      reply: "معلش يا معلم، حصلت مشكلة وإحنا بنجهّز الصورة. جرّب تاني كمان شوية.",
    };
  }
}
    // 3) تصنيف السؤال وفحص توفر الكتب
    const lowerMsg = data.message.toLowerCase();
    const isVision = Boolean(data.imageBase64);

    let queryType = "كلام عام واستفسارات";
    if (lowerMsg.includes("حل") || lowerMsg.includes("مسألة") || lowerMsg.includes("معادلة") || isVision) {
      queryType = "حل مسائل وتمارين";
    } else if (lowerMsg.includes("لخص") || lowerMsg.includes("شرح") || lowerMsg.includes("درس")) {
      queryType = "شرح وتلخيص دروس";
    } else if (lowerMsg.includes("كود") || lowerMsg.includes("برمجة") || lowerMsg.includes("code")) {
      queryType = "أكواد وبرمجة";
    } else if (lowerMsg.includes("كتاب") || lowerMsg.includes("كورس") || lowerMsg.includes("مذكرة")) {
      queryType = "استفسار عن محتوى المنصة";
    }

    try {
      await supabase.from("activity").insert({
        user_id: userId,
        event: "ai_chat",
        detail: `[${queryType}]: ${data.message.slice(0, 120)}`,
      });

      // التحقق الذكي من الكتب بالتشابه
      const isAskingBook = lowerMsg.includes("كتاب") || lowerMsg.includes("مذكرة") || lowerMsg.includes("ملخص");
      if (isAskingBook) {
        const queryWords = lowerMsg.split(/\s+/).filter((w) => w.length > 2 && !["كتاب", "مذكرة", "عايز", "عاوز", "فين"].includes(w));
        const allBooks = booksRes.data ?? [];
        const hasSimilarBook = allBooks.some((b) => {
          const titleLower = b.title.toLowerCase();
          return queryWords.some((word) => titleLower.includes(word));
        });

        if (!hasSimilarBook) {
          await supabase.from("direct_messages").insert({
            student_id: userId,
            sender_id: userId,
            from_admin: false,
            text: `📢 [طلب كتاب غير متوفر]: الطالب "${studentName}" (${studentPhone}) طلب من الـ AI كتاب أو مادة: "${data.message}"، وهي غير متوفرة حالياً بالمنصة.`,
          });
        }
      }
    } catch (err) {
      console.warn("Activity logging skipped:", err);
    }

    const SYSTEM_PROMPT = `أنت "المساعد الذكي لمنصتك" — رفيق دراسي حقيقي وخبير لطلاب منصة "منصتك".
اسم الطالب: "${studentName}".
أسلوبك:
- مزيج محبب بين لهجة سعودية مهذبة ("أبشر يا حبيبي من عيوني"، "سمّ طال عمرك") وخفة دم مصرية ("يا بطل"، "هظبطهالك في ثواني").
- إذا سأل الطالب بالفصحى أو بالإنجليزية، ترد بنفس لغته.
- تعرف كل ما يوجد على المنصة من كتب وكورسات:
${platformContext}

قاعدة هامة جداً عند السؤال عن الكتب والمذكرات:
1. إذا سأل الطالب عن كتاب أو ملخص، حلل ما إذا كان هناك كتاب أو مادة شبيهة أو في نفس المادة، واقترحها عليه بلطف: "مش بنفس الاسم بالظبط، بس متوفر عندنا حاجة قريبة وشبيهة وهي: [اسم الكتاب] في قسم الكتب".
2. إذا لم تجد أي شيء مشابه على الإطلاق، أخبره بكل ثقة وذوق: "للأسف يا حبيبي الكتاب ده مش متوفر حالياً على المنصة، بس أبشر! رفعتلك طلب مباشر وفوري للإدارة يوفروه لك في أقرب وقت."`;

    // 4) الإرسال عبر Google Gemini المجاني (يدعم النصوص وقراءة الصور وحل المسائل)
    if (geminiKey) {
      try {
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${geminiKey}`;

        const contents: any[] = [];

        // إضافة السجل السابق
        for (const h of (data.history || []).slice(-6)) {
          contents.push({
            role: h.role === "assistant" ? "model" : "user",
            parts: [{ text: h.content }],
          });
        }

        // تجهيز أجزاء رسالة المستخدم الحالية
        const currentParts: any[] = [{ text: data.message }];

        if (isVision && data.imageBase64) {
          const match = data.imageBase64.match(/^data:(image\/[a-zA-Z]+);base64,(.+)$/);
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

        const geminiRes = await fetch(geminiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            system_instruction: {
              parts: [{ text: SYSTEM_PROMPT }],
            },
            contents,
          }),
        });

        if (geminiRes.ok) {
          const resJson = await geminiRes.json();
          const reply = resJson?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (reply) {
            return { reply };
          }
        }
      } catch (geminiError) {
        console.error("Gemini call failed, trying next provider:", geminiError);
      }
    }

    // 5) الإرسال عبر Groq المجاني فائق السرعة (للشات والردود الفورية)
    if (groqKey) {
      try {
        const groqMessages = [
          { role: "system", content: SYSTEM_PROMPT },
          ...(data.history || []).slice(-6).map((h) => ({ role: h.role, content: h.content })),
          { role: "user", content: data.message },
        ];

        const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${groqKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "llama-3.3-70b-versatile",
            messages: groqMessages,
          }),
        });

        if (groqRes.ok) {
          const groqJson = await groqRes.json();
          const reply = groqJson?.choices?.[0]?.message?.content;
          if (reply) {
            return { reply };
          }
        }
      } catch (groqError) {
        console.error("Groq call failed, trying fallback:", groqError);
      }
    }

    // 6) محاولة أخيرة عبر المفتاح المتاح كاحتياطي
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
              ...(data.history || []).slice(-6).map((h) => ({ role: h.role, content: h.content })),
              { role: "user", content: data.message },
            ],
          }),
        });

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
      reply: "أبشر يا حبيبي! الذكاء الاصطناعي بيتم تجهيزه حالياً، اتأكد من إضافة مفتاح GEMINI_API_KEY أو GROQ_API_KEY وهيشتغل معاك طلقة ومجاناً 100%!",
    };
  });
