// مترجم لغة الإشارة: بياخد صورة كادر من كاميرا الطالب ويحوّلها نص عربي
// بالذكاء الاصطناعي (Gemini Vision). مفيش تخزين لأي صورة — الكادر بيتحلل وبيتمسح.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

type Body = { image?: string; mode?: "letters" | "words"; history?: string };

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

const MODELS = ["gemini-flash-latest", "gemini-2.5-flash", "gemini-flash-lite-latest"];

async function visionJson(prompt: string, dataUrl: string): Promise<string> {
  const key = process.env.GEMINI_API_KEY_2 || process.env.GEMINI_API_KEY;
  if (!key) return "";
  const m = dataUrl.match(/^data:(image\/[a-zA-Z+.-]+);base64,(.+)$/);
  if (!m) return "";
  const mimeType = m[1];
  const data = m[2];
  for (const model of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data } }],
              },
            ],
            generationConfig: { temperature: 0, responseMimeType: "application/json" },
          }),
          signal: AbortSignal.timeout(15000),
        },
      );
      if (!res.ok) continue;
      const j = (await res.json()) as any;
      const text = j?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join("") || "";
      if (text.trim()) return text;
    } catch {
      /* بنجرب الموديل اللي بعده */
    }
  }
  return "";
}

function parse(text: string) {
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const s = cleaned.indexOf("{");
  const e = cleaned.lastIndexOf("}");
  if (s < 0 || e <= s) return null;
  try {
    const raw = JSON.parse(cleaned.slice(s, e + 1)) as any;
    return {
      detected: Boolean(raw?.detected),
      text: String(raw?.text ?? "").slice(0, 200),
      confidence: Math.max(0, Math.min(100, Number(raw?.confidence) || 0)),
      alternatives: Array.isArray(raw?.alternatives)
        ? raw.alternatives.slice(0, 3).map((a: any) => String(a).slice(0, 20)).filter(Boolean)
        : [],
      note: String(raw?.note ?? "").slice(0, 200),
    };
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/api/sign")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
        const authHeader = request.headers.get("authorization") || "";
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
        if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !token) return json({ error: "غير مصرح" }, 401);

        const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: userData, error: userError } = await supabase.auth.getUser(token);
        if (userError || !userData?.user?.id) return json({ error: "غير مصرح" }, 401);

        let body: Body = {};
        try {
          body = (await request.json()) as Body;
        } catch {
          return json({ error: "طلب غير صالح" }, 400);
        }
        const image = String(body.image || "");
        if (!image.startsWith("data:image/") || image.length > 2_500_000)
          return json({ error: "صورة غير صالحة" }, 400);

        const mode = body.mode === "words" ? "words" : "letters";
        const history = String(body.history || "").slice(-200);

        const prompt =
          mode === "letters"
            ? `إنت مترجم لغة إشارة عربية (Egyptian/Arabic Sign Language) للطلاب الصم وضعاف السمع.
في الصورة إيد واحدة أو أكتر بتعمل حرف/إشارة fingerspelling.
شوف شكل الإيد والوضع بتاع الصوابع وحاول تحدّد الحرف العربي المقصود.
قارن شكل الإيد بالأبجدية الإصبعية العربية/المصرية المعروفة.
لو الإيد مش واضحة أو مش موجودة، detected=false.
رجّع JSON فقط:
{"detected":true/false,"text":"أرجح حرف","confidence":0-100,"alternatives":["حرف تاني محتمل","تالت"],"note":"سبب مختصر بالعربي"}
مهم: متخمّنش عشوائي — لو الحرف مش واضح خلي confidence أقل من 40 وقول في note إن الإشارة مش واضحة.`
            : `إنت مترجم لغة إشارة عربية (Egyptian/Arabic Sign Language) للطلاب الصم وضعاف السمع.
في الصورة إيد أو أكتر بتعمل كلمة/إشارة كاملة. السياق اللي اتقال قبل كده: "${history}"
رجّع الكلمة أو الجملة القصيرة اللي الإشارة بتعنيها بالعربي الفصيح المبسط.
لو مفيش إشارة واضحة، detected=false.
رجّع JSON فقط:
{"detected":true/false,"text":"الكلمة أو الجملة","confidence":0-100,"alternatives":["كلمة بديلة"],"note":"سبب مختصر بالعربي"}`;

        const raw = await visionJson(prompt, image);
        const result = parse(raw);
        if (!result) return json({ error: "التحليل مش متاح دلوقتي — جرّب تاني" }, 503);

        // مفيش أي صورة بتتخزن — بنسجّل الحدث بس
        if (result.detected && result.text.trim()) {
          await supabase.from("activity").insert({
            user_id: userData.user.id,
            event: "استخدام مترجم لغة الإشارة",
            detail: `${mode === "letters" ? "حرف" : "كلمة"}: ${result.text.slice(0, 60)} (ثقة ${result.confidence}%)`.slice(0, 200),
          });
        }

        return json(result);
      },
    },
  },
});
