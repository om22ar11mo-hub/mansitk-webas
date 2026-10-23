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
    const apiKey = process.env["LOVABLE_API_KEY"] || process.env["OPENAI_API_KEY"];

    // 1) جلب محتويات المنصة الحقيقية للـ AI ليكون عارفاً بكل ما فيها
    const [coursesRes, booksRes, teachersRes, materialsRes, profileRes] = await Promise.all([
      supabase.from("courses").select("title, description, track").limit(50),
      supabase.from("books").select("title, grade, track, author").limit(100),
      supabase.from("youtube_links").select("name, subject").limit(50),
      supabase.from("materials").select("title, subject").limit(50),
      supabase.from("profiles").select("name, phone").eq("id", userId).maybeSingle(),
    ]);

    const studentName = profileRes.data?.name || "طالب";
    const studentPhone = profileRes.data?.phone || "غير مسجل";

    const availableCourses = (coursesRes.data ?? []).map((c) => `- كورس: "${c.title}" (${c.track || "عام"})`).join("\n");
    const availableBooks = (booksRes.data ?? []).map((b) => `- كتاب: "${b.title}" (${b.grade || ""})`).join("\n");
    const availableTeachers = (teachersRes.data ?? []).map((t) => `- مدرس: ${t.name} (مادة: ${t.subject})`).join("\n");
    const availableFiles = (materialsRes.data ?? []).map((m) => `- ملف: "${m.title}" (مادة: ${m.subject || ""})`).join("\n");

    const platformContext = `
محتويات منصتك التعليمية الحالية المتوفرة رسمياً:
المدرسون المسجلون:
${availableTeachers || "لا يوجد مدرسون حالياً"}

الكورسات المتوفرة:
${availableCourses || "لا توجد كورسات حالياً"}

الكتب ومذكرات الـ PDF المتوفرة:
${availableBooks || "لا توجد كتب حالياً"}

الملفات الإضافية:
${availableFiles || "لا توجد ملفات حالياً"}
`;

    // 2) وضع توليد وتصميم الصور
    if (data.mode === "image") {
      try {
        await supabase.from("activity").insert({
          user_id: userId,
          event: "ai_image",
          detail: data.message.slice(0, 150),
        });

        const res = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/gpt-image-2.5-sunburst",
            prompt: data.message,
            n: 1,
            size: "1024x1024",
          }),
        });

        if (res.ok) {
          const json = await res.json();
          const item = json?.data?.[0];
          const imgUrl = item?.url || (item?.b64_json ? `data:image/png;base64,${item.b64_json}` : null);
          if (imgUrl) {
            return {
              reply: "أبشر يا فنان! صممت لك الصورة اللي طلبتها بالظبط، شوف كدة وقولي رأيك 🎨:",
              imageUrl: imgUrl,
            };
          }
        }
      } catch (e) {
        console.error("Image generation error:", e);
      }
      return {
        reply: "أبشر يا حبيبي، حاولت أرسم الصورة بس حصل ضغط على السيرفر، جرب تاني ومن عيوني!",
      };
    }

    // 3) وضع المحادثة وقراءة الصور وفهم سياق المنصة
    try {
      const isVision = Boolean(data.imageBase64);
      const model = isVision ? "google/gemini-3.8-flash" : "openai/chat-latest";

      // فحص نوع السؤال لتسجيله في إحصائيات الأدمن
      const lowerMsg = data.message.toLowerCase();
      let queryType = "كلام عام واستفسارات";
      if (lowerMsg.includes("حل") || lowerMsg.includes("مسألة") || lowerMsg.includes("معادلة") || isVision) {
        queryType = "حل مسائل وتمارين";
      } else if (lowerMsg.includes("لخص") || lowerMsg.includes("شرح") || lowerMsg.includes("درس")) {
        queryType = "شرح وتلخيص دروس";
      } else if (lowerMsg.includes("كود") || lowerMsg.includes("برمجة") || lowerMsg.includes("python") || lowerMsg.includes("code")) {
        queryType = "أكواد وبرمجة";
      } else if (lowerMsg.includes("كتاب") || lowerMsg.includes("كورس") || lowerMsg.includes("مذكرة")) {
        queryType = "استفسار عن محتوى المنصة";
      }

      // تسجيل الاستخدام في سجل النشاط
      await supabase.from("activity").insert({
        user_id: userId,
        event: "ai_chat",
        detail: `[${queryType}]: ${data.message.slice(0, 120)}`,
      });

      // التحقق مما إذا كان الطالب يسأل عن كتاب غير متوفر لإبلاغ الأدمن
      const isAskingBook = lowerMsg.includes("كتاب") || lowerMsg.includes("مذكرة") || lowerMsg.includes("ملخص");
      if (isAskingBook) {
        // فحص هل الكتاب موجود في قائمة الكتب
        const bookMatches = (booksRes.data ?? []).some((b) =>
          data.message.includes(b.title) || b.title.includes(data.message.trim())
        );
        if (!bookMatches) {
          // إرسال تنبيه في رسايل الطلاب للإدارة
          await supabase.from("direct_messages").insert({
            student_id: userId,
            sender_id: userId,
            from_admin: false,
            text: `📢 [طلب كتاب غير متوفر]: الطالب "${studentName}" (${studentPhone}) سأل الذكاء الاصطناعي عن: "${data.message}"، والكتاب غير متوفر حالياً على المنصة.`,
          });
        }
      }

      const SYSTEM_PROMPT = `أنت "المساعد الذكي لمنصتك" — رفيق دراسي حقيقي وخبير لكل طلاب منصة "منصتك".
اسم الطالب الذي تتحدث معه: "${studentName}".
أسلوبك:
- مزيج طبيعي محبب بين ذوق وكرم اللهجة السعودية وجدعنة وخفة دم اللهجة المصرية ("أبشر يا حبيبي من عيوني"، "سمّ طال عمرك هبسطهالك في ثواني"، "يا هلا بيك يا بطل").
- لو الطالب سألك بالفصحى أو بالإنجليزي أو كود برمجي، تجاوبه فوراً بنفس لغته واحترافيته.
- تعرف كل ما يوجد على المنصة من كورسات ومدرسين وكتب وملفات وتوجه الطالب إليها بدقة:
${platformContext}

ملاحظة هامة: إذا سألك الطالب عن كتاب أو كورس أو مدرس غير موجود في القائمة أعلاه، أخبره بكل ذوق:
"للأسف يا حبيبي الكتاب/الكورس ده مش متوفر حالياً على المنصة، بس أبشر! بعتت طلب تلقائي للإدارة يوفروه في أقرب وقت."`;

      // تجهيز سجل المحادثات (Multi-turn Context)
      const formattedHistory = (data.history || []).slice(-8).map((h) => ({
        role: h.role,
        content: h.content,
      }));

      const userContent = isVision
        ? [
            { type: "text", text: data.message },
            { type: "image_url", image_url: { url: data.imageBase64 } },
          ]
        : data.message;

      const messagesPayload = [
        { role: "system", content: SYSTEM_PROMPT },
        ...formattedHistory,
        { role: "user", content: userContent },
      ];

      const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: messagesPayload,
        }),
      });

      if (res.ok) {
        const json = await res.json();
        const reply = json?.choices?.[0]?.message?.content?.trim();
        if (reply) return { reply };
      }
    } catch (e) {
      console.error("AI Assistant error:", e);
    }

    return {
      reply: "أبشر يا غالي، حصل تعليق بسيط في الشبكة. اسألني تاني ومن عيوني هرد عليك فوراً!",
    };
  });
