// تحليل تقدّم الطالب بالذكاء الاصطناعي: بيقرا سجل درجاته كله ويقول مين اتحسن،
// مين نزل، وإيه أولوية الأسبوع. مفيش تحليل بقواعد هنا — ده AI بس.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

type Entry = { subject: string; score: number; max: number; pct: number; recorded_at: string };

type Analysis = {
  headline: string;
  improved: { subject: string; from: number; to: number; note: string }[];
  dropped: { subject: string; from: number; to: number; note: string }[];
  priority: string;
  steps: string[];
};


/** بيسأل Gemini الأول، ولو وقع بيروح Groq — عشان جروك يبقى احتياطي بس. */
async function aiJson(prompt: string, temperature: number): Promise<string> {
  const geminiKey = process.env.GEMINI_KEY_ANALYSIS || process.env.GEMINI_API_KEY_2 || process.env.GEMINI_API_KEY;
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
        const text =
          data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join("") || "";
        if (text.trim()) return text;
      }
    } catch {
      // بنروح لجروك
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

function jsonResponse(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function parseAnalysis(text: string): {
  headline: string;
  priority: string;
  steps: string[];
  notes: Record<string, string>;
} | null {
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const raw = JSON.parse(cleaned.slice(start, end + 1)) as any;
    const notes: Record<string, string> = {};
    if (raw?.notes && typeof raw.notes === "object") {
      for (const [k, v] of Object.entries(raw.notes)) notes[String(k).trim()] = String(v).slice(0, 200);
    }
    return {
      headline: String(raw?.headline || "").slice(0, 300),
      priority: String(raw?.priority || "").slice(0, 200),
      steps: Array.isArray(raw?.steps) ? raw.steps.slice(0, 5).map((x: any) => String(x).slice(0, 200)) : [],
      notes,
    };
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/api/study-progress")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
        const geminiKey = process.env.GEMINI_KEY_ANALYSIS || process.env.GEMINI_API_KEY_2 || process.env.GEMINI_API_KEY;

        const authHeader = request.headers.get("authorization") || "";
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
        if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !token) return jsonResponse({ error: "غير مصرح" }, 401);

        const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: userData, error: userError } = await supabase.auth.getUser(token);
        const userId = userData?.user?.id;
        if (userError || !userId) return jsonResponse({ error: "غير مصرح" }, 401);

        let body: { subject?: string } = {};
        try {
          body = (await request.json()) as { subject?: string };
        } catch {
          body = {};
        }
        const onlySubject = String(body?.subject || "").trim();

        const { data: rows } = await supabase
          .from("study_grades")
          .select("subject, score, max, pct, recorded_at")
          .order("recorded_at", { ascending: false })
          .limit(200);
        let entries = (rows ?? []) as Entry[];
        if (onlySubject) entries = entries.filter((e) => e.subject === onlySubject);
        if (entries.length < 2) {
          return jsonResponse({ error: "محتاج درجتين على الأقل لمادة واحدة عشان نحلّل تقدمك" }, 400);
        }
        if (!geminiKey && !process.env.GROQ_API_KEY) return jsonResponse({ error: "التحليل بالذكاء الاصطناعي مش متاح دلوقتي" }, 503);

        const bySubject = new Map<string, Entry[]>();
        for (const e of entries) {
          const list = bySubject.get(e.subject) ?? [];
          list.push(e);
          bySubject.set(e.subject, list);
        }
        const lines: string[] = [];
        for (const [subject, list] of bySubject) {
          const seq = list.slice(0, 4).map((e) => `${e.pct}% (${e.score}/${e.max}) في ${e.recorded_at.slice(0, 10)}`);
          lines.push(`- ${subject}: ${seq.join(" ← ")}`);
        }

        // الفروق بتتحسب في الكود — الذكاء الاصطناعي بيكتب الصياغة بس
        const statsAll = [...bySubject.entries()].map(([subject, list]) => {
          const curr = list[0];
          const prev = list[1];
          return { subject, curr: curr.pct, prev: prev ? prev.pct : null, delta: prev ? curr.pct - prev.pct : null };
        });
        const stats = onlySubject ? statsAll.filter((x) => x.subject === onlySubject) : statsAll;
        const improved = stats.filter((x) => (x.delta ?? 0) >= 3);
        const dropped = stats.filter((x) => (x.delta ?? 0) <= -3);
        const focus = [...stats].sort((a, b) => {
          const aDrop = (a.delta ?? 0) <= -3 ? 1 : 0;
          const bDrop = (b.delta ?? 0) <= -3 ? 1 : 0;
          if (aDrop !== bDrop) return bDrop - aDrop;
          return a.curr - b.curr;
        })[0];

        const prompt = onlySubject
          ? `إنت محلل تعليمي في منصة مصرية. دي درجات طالب في مادة ${onlySubject} بس (الأحدث الأول):
${entries
  .slice(0, 6)
  .map((e) => `- ${e.pct}% (${e.score}/${e.max}) في ${e.recorded_at.slice(0, 10)}`)
  .join("\n")}

اكتب JSON فقط:
{"headline":"سطر واحد عن حالته في المادة دي بالأرقام","priority":"إيه اللي يركز عليه فيها الأسبوع ده","steps":["خطوة عملية","خطوة عملية","خطوة عملية"],"notes":{"${onlySubject}":"سبب مختصر للتغير"}}
قواعد: استخدم الأرقام دي بس، عربي بسيط ومحدد، ممنوع كلام عام.`
          : `إنت محلل تعليمي في منصة مصرية. دي درجات طالب (الأحدث الأول لكل مادة):
${lines.join("\n")}

الحساب اللي اتعمل في الكود (متغيّرش فيه):
- اتحسن: ${improved.map((x) => `${x.subject} ${x.prev}%→${x.curr}%`).join(" | ") || "مفيش"}
- نزل: ${dropped.map((x) => `${x.subject} ${x.prev}%→${x.curr}%`).join(" | ") || "مفيش"}
- أولوية الأسبوع: ${focus?.subject ?? "مفيش"} (${focus?.curr ?? 0}%)

اكتب JSON فقط:
{"headline":"جملة واحدة عن حالته بالأرقام اللي فوق","priority":"ليه المادة دي أولوية، ومهمة واحدة محددة بمدة","steps":["خطوة عملية","خطوة عملية","خطوة عملية"],"notes":{"اسم المادة":"سبب مختصر للتغير"}}
قواعد: متغيّرش أي رقم، ومتحسبش فروق جديدة. الـnotes للمواد اللي في قايمة اتحسن أو نزل بس. عربي بسيط ومحدد، ممنوع كلام عام زي «ذاكر أكتر».`;

        try {
          const text = await aiJson(prompt, 0.3);
          if (!text.trim()) return jsonResponse({ error: "الذكاء الاصطناعي مردّش" }, 502);
          const parsed = parseAnalysis(text);
          if (!parsed) return jsonResponse({ error: "التحليل مش مفهوم" }, 502);
          const withNote = (x: (typeof stats)[number]) => ({
            subject: x.subject,
            from: x.prev ?? 0,
            to: x.curr,
            note: parsed.notes[x.subject] ?? "",
          });
          return jsonResponse({
            analysis: {
              headline: parsed.headline,
              improved: improved.map(withNote),
              dropped: dropped.map(withNote),
              priority: parsed.priority,
              steps: parsed.steps,
            },
            entries: entries.length,
            subjects: bySubject.size,
          });
        } catch {
          return jsonResponse({ error: "تعذّر التحليل" }, 502);
        }
      },
    },
  },
});
