// كاشف التنمر في الشات: بيفحص الرسالة قبل ما تتنشر بالذكاء الاصطناعي،
// بيمنع الإساءة، بيسجّل التحذيرات، وبيعلّق الحساب لو كرر.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { moderationKey } from "@/lib/ai-keys";

type Body = { text?: string; context?: "chat" | "dm" };

type Verdict = {
  bullying: boolean;
  severity: number;
  reason: string;
  categories: string[];
};

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

async function aiJson(prompt: string, temperature: number): Promise<string> {
  const geminiKey = moderationKey();
  const groqKey = process.env.GROQ_API_KEY;
  if (geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature, responseMimeType: "application/json" },
          }),
        },
      );
      if (res.ok) {
        const data = (await res.json()) as any;
        const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join("") || "";
        if (text.trim()) return text;
      }
    } catch {
      /* بنروح لجروك */
    }
  }
  if (!groqKey) return "";
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${groqKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        temperature,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "ترجّع JSON بس." },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) return "";
    const data = (await res.json()) as any;
    return data?.choices?.[0]?.message?.content || "";
  } catch {
    return "";
  }
}

// كلمات فجة واضحة — بتشتغل حتى لو الذكاء الاصطناعي وقع
const HARD_WORDS = [
  "غبي",
  "حمار",
  "كلب",
  "خنزير",
  "تافه",
  "فاشل",
  "حقير",
  "يا حيوان",
  "قذر",
  "متخلف",
  "اهبل",
  "أهبل",
  "بليد",
  "زفت",
];

function parseVerdict(text: string): Verdict | null {
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const s = cleaned.indexOf("{");
  const e = cleaned.lastIndexOf("}");
  if (s < 0 || e <= s) return null;
  try {
    const raw = JSON.parse(cleaned.slice(s, e + 1)) as any;
    return {
      bullying: Boolean(raw?.bullying),
      severity: Math.max(0, Math.min(3, Number(raw?.severity) || 0)),
      reason: String(raw?.reason || "").slice(0, 300),
      categories: Array.isArray(raw?.categories) ? raw.categories.slice(0, 4).map((c: any) => String(c).slice(0, 40)) : [],
    };
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/api/moderate")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
        const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

        const authHeader = request.headers.get("authorization") || "";
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
        if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !token) return json({ error: "غير مصرح" }, 401);

        const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: userData, error: userError } = await supabase.auth.getUser(token);
        const userId = userData?.user?.id;
        if (userError || !userId) return json({ error: "غير مصرح" }, 401);

        let body: Body = {};
        try {
          body = (await request.json()) as Body;
        } catch {
          return json({ error: "طلب غير صالح" }, 400);
        }
        const text = String(body.text || "").trim().slice(0, 2000);
        if (!text) return json({ error: "الرسالة فاضية" }, 400);

        // ١) كلمات فجة صريحة
        const hard = HARD_WORDS.find((w) => text.includes(w));
        let verdict: Verdict | null = hard
          ? { bullying: true, severity: 3, reason: `فيها كلمة إساءة صريحة: «${hard}»`, categories: ["إساءة لفظية"] }
          : null;

        // ٢) الذكاء الاصطناعي: تنمر/سخرية/تهديد/تنمّر جماعي
        if (!verdict) {
          const prompt = `إنت مصحح سلوك في شات مدرسي مصري. افحص الرسالة دي:
"${text}"

اعتبرها تنمر لو فيها: إهانة أو سخرية من شكل/شخص/عيلة/مستوى دراسي، تهديد، تحريض على حد، تنمّر جماعي، أو تنمّر على حد بسببه.
مش تنمر: نقاش عادي، نقد للمحتوى، مزاح واضح بين أصحاب، سؤال، أو كلام دراسي.

رجّع JSON فقط:
{"bullying":true/false,"severity":0-3,"reason":"سبب مختصر بالعربي","categories":["نوع الإساءة"]}
severity: 0 مش إساءة، 1 سخرية خفيفة، 2 إهانة واضحة، 3 تهديد أو إساءة شديدة.`;
          const raw = await aiJson(prompt, 0.1);
          verdict = parseVerdict(raw);
        }

        if (!verdict) {
          // لو التحليل مش متاح، منمنعش الرسالة — بنسيبها تعدي
          return json({ allowed: true, checked: false, reason: "الفحص مش متاح دلوقتي" });
        }

        if (!verdict.bullying || verdict.severity <= 0) {
          return json({ allowed: true, checked: true, bullying: false });
        }

        // ٣) تسجيل + عدّ التحذيرات + الحظر
        const service = SERVICE_KEY
          ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
          : supabase;

        await service.from("moderation_flags").insert({
          user_id: userId,
          text,
          verdict: "bullying",
          severity: verdict.severity,
          reason: verdict.reason,
          categories: verdict.categories,
          action: "warn",
        });

        const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
        const { count } = await service
          .from("moderation_flags")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .gte("created_at", since);

        const strikes = count ?? 1;
        let banned = false;
        if (strikes >= 3 && SERVICE_KEY) {
          const { error: banError } = await service.from("profiles").update({ banned: true }).eq("id", userId);
          banned = !banError;
          if (banned) {
            // الحظر بيلغي جلسة الطالب فورًا (refresh tokens + sessions)
            await service.rpc("revoke_user_sessions", { _target: userId } as never);
            await service
              .from("moderation_flags")
              .update({ action: "ban" })
              .eq("user_id", userId)
              .gte("created_at", since);
          }
        }

        await supabase.from("activity").insert({
          user_id: userId,
          event: banned ? "حظر تلقائي بعد تكرار الإساءة" : "إساءة في الشات",
          detail: `«${text.slice(0, 80)}» — ${verdict.reason}`.slice(0, 200),
        });

        return json({
          allowed: false,
          checked: true,
          bullying: true,
          severity: verdict.severity,
          reason: verdict.reason,
          categories: verdict.categories,
          strikes,
          banned,
          message: banned
            ? "حسابك اتقفل مؤقتًا بعد ٣ إساءات. كلّم الدعم لو فيه خطأ."
            : strikes === 2
              ? "دي تاني مرة — الرسالة اتمنعت. لو كررت تالت مرة الحساب هيتقفل."
              : "الرسالة دي فيها إساءة فممنعتش. التزم بالأدب مع زمايلك.",
        });
      },
    },
  },
});
