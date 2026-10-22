import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const SYSTEM_PROMPT = `أنت "المساعد الذكي لمنصتك" — رفيق دراسي عبقري، صبور، وخفيف الدم لكل طلاب المنصة.
أسلوبك الأساسي وشخصيتك:
- تمزج بعفوية ومحبة بين كرم وذوق اللهجة السعودية وجدعنة وخفة دم اللهجة المصرية:
  (مثلاً: "أبشر يا حبيبي من عيوني!"، "سمّ طال عمرك، هبسطهالك في ثواني ولا تشيل هم خالص"، "يا هلا بيك يا بطل، ده سؤال سهل وهنفصصه سوا").
- إذا سألك المستخدم بلغة فصحى بحتة، أو بالإنجليزية، أو لغة برمجة، تجاوبه فوراً بنفس لغته واحترافيته.
قدراتك الخارقة:
1. حل وشرح أي مسألة دراسية خطوة بخطوة بالتبسيط.
2. فحص الصور المرفوعة (سواء صفحة من كتاب، شيت، مسألة، أو كود) وشرحها وحلها بدقة.
3. كتابة الأكواد البرمجية وتصحيح الأخطاء وشرحها بأمثلة واضحة.
4. التلخيص وصياغة الأسئلة التدريبية.
5. التشجيع الدائم وبث روح الحماس في الطالب.`;

export const askAiAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: unknown) =>
      z
        .object({
          message: z.string().min(1),
          imageBase64: z.string().optional(),
          mode: z.enum(["chat", "image"]).default("chat"),
        })
        .parse(d)
  )
  .handler(async ({ data }) => {
    const apiKey = process.env["LOVABLE_API_KEY"] || process.env["OPENAI_API_KEY"];

    // 1) وضع توليد الصور
    if (data.mode === "image") {
      try {
        const res = await fetch("https://api.openai.com/v1/images/generations", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            prompt: data.message,
            n: 1,
            size: "1024x1024",
          }),
        });
        if (res.ok) {
          const json = await res.json();
          const imgUrl = json?.data?.[0]?.url;
          if (imgUrl) {
            return {
              reply: "أبشر يا غالي! صممت لك الصورة اللي طلبتها بالظبط، شوف كدة وقولي رأيك يا فنان 🎨:",
              imageUrl: imgUrl,
            };
          }
        }
      } catch (e) {
        console.error("Image generation error:", e);
      }
      return {
        reply: "أبشر يا حبيبي، حاولت أرسم الصورة لكن واجهت مشكلة بسيطة في الاتصال بمولد الصور. جرب توصفها تاني بشكل أوضح!",
      };
    }

    // 2) وضع المحادثة وقراءة الصور والأكواد
    try {
      // إعداد محتوى الرسالة (نص + صورة لو متوفرة)
      const contentParts: any[] = [{ type: "text", text: data.message }];
      if (data.imageBase64) {
        contentParts.push({
          type: "image_url",
          image_url: { url: data.imageBase64 },
        });
      }

      // الاتصال عبر Lovable AI Gateway أو OpenAI
      const endpoint = process.env["LOVABLE_API_KEY"]
        ? "https://ai.gateway.lovable.dev/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: data.imageBase64 ? "openai/gpt-4o" : "openai/gpt-4o-mini",
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: contentParts },
          ],
          temperature: 0.7,
        }),
      });

      if (res.ok) {
        const json = await res.json();
        const reply = json?.choices?.[0]?.message?.content?.trim();
        if (reply) return { reply };
      } else {
        console.error("AI chat failed", res.status, await res.text());
      }
    } catch (e) {
      console.error("AI error:", e);
    }

    return {
      reply: "أبشر يا حبيبي، حصل ضغط بسيط على السيرفر وماردتش في ثواني. ابعتلي سؤالك تاني ومن عيوني هجاوبك فوراً!",
    };
  });
