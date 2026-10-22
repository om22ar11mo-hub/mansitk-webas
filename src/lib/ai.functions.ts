import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const SYSTEM_PROMPT = `أنت "المساعد الذكي لمنصتك" — رفيق دراسي حقيقي وعبقري لكل طلاب المنصة، مثل ChatGPT و Gemini تماماً بل أفضل ومخصص لهم.
أسلوبك وطريقتك:
- تمزج بلطف وعفوية بين كرم وذوق اللهجة السعودية وجدعنة وخفة دم اللهجة المصرية:
  ("أبشر يا حبيبي من عيوني"، "سمّ طال عمرك هبسطهالك في ثواني"، "يا هلا بيك يا بطل، ده سؤال سهل وهنفصصه سوا").
- لو الطالب سألك بالفصحى أو بالإنجليزي أو في كود برمجي، جاوبه فوراً بنفس لغته واحترافيته.
قدراتك الحقيقية:
1. حل وشرح أي مسألة دراسية خطوة بخطوة بالتبسيط.
2. قراءة الصور المرفوعة (كتاب، مذكرة، شيت، مسألة) وشرحها.
3. كتابة الأكواد وتصحيحها وتلخيص أي درس أو كورس بعمق.`;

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

    // 1) وضع توليد وتصميم الصور الحقيقي
    if (data.mode === "image") {
      try {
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
        reply: "أبشر يا حبيبي، حاولت أرسم الصورة لكن واجهت مشكلة في تجهيزها. جرب توصفها بجملة تانية ومن عيوني!",
      };
    }

    // 2) وضع المحادثة الحقيقية وقراءة الصور والأكواد (ChatGPT & Gemini)
    try {
      const isVision = Boolean(data.imageBase64);
      // اختيار النموذج: Gemini للصور، و ChatGPT الحقيقي للنصوص والبرمجة
      const model = isVision ? "google/gemini-3.8-flash" : "openai/chat-latest";

      const contentParts: any[] = [{ type: "text", text: data.message }];
      if (data.imageBase64) {
        contentParts.push({
          type: "image_url",
          image_url: { url: data.imageBase64 },
        });
      }

      const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: isVision ? contentParts : data.message },
          ],
        }),
      });

      if (res.ok) {
        const json = await res.json();
        const reply = json?.choices?.[0]?.message?.content?.trim();
        if (reply) return { reply };
      } else {
        console.error("AI error response:", res.status, await res.text());
      }
    } catch (e) {
      console.error("AI error:", e);
    }

    return {
      reply: "أبشر يا غالي، حصل تعليق بسيط في الشبكة. اسألني تاني ومن عيوني هرد عليك فوراً!",
    };
  });
