// تصحيح امتحان: الطالب يرفع صورة/PDF لامتحانه (بإجاباته)، والموديل يحدد الأخطاء
// ونوع كل خطأ والمهارة اللي وراه، ويطلع تقرير + أسئلة تدريب على نفس النمط.
// الصور بتوصل مدمجة وبتتبعت للموديل — مش بتتخزن.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { signKey } from "@/lib/ai-keys";

type Body = {
  images?: string[];
  text?: string;
  subject?: string;
  grade?: string;
  lang?: string;
  /** لو موجود: بنولّد سؤال تدريب واحد على مهارة معينة */
  drill?: { skill: string; errorType?: string; subject?: string; lang?: string; avoid?: string };
};

const MODELS = ["gemini-3-flash-preview", "gemini-flash-lite-latest"];

const CORRECT_SYSTEM = `أنت مصحح امتحانات مصري خبير في امتحانات الوزارة (ثانوي).
بتشوف ورقة الامتحان بإجابات الطالب اللي مكتوبة بإيده، وبتحكم على كل سؤال لوحده.

قواعد:
1. اقرا كل سؤال وإجابة الطالب اللي جنبه. لو إجابة الطالب مش مقروءة أو مش باينة، حط verdict="غير واضح" وما تخمّنش.
2. verdict واحدة من: "صح" / "غلط" / "ناقص" / "غير واضح".
3. error_type واحدة من: "فهم السؤال" / "خطأ حسابي" / "نسيان قانون أو تعريف" / "خطأ في الخطوات" / "نقص في الإجابة" / "خطأ لغوي" / "مفيش".
4. skill: اسم المفهوم أو الدرس اللي السؤال بيقيسه (قصير ومحدد، زي "قانون أوم" أو "الاشتقاق").
5. why: سبب الخطأ في سطر واحد بالعامية المصرية.
6. drills: لكل نقطة ضعف (error_type مش "مفيش") اقترح سؤال تدريب واحد على نفس النمط، ومعاه الإجابة النموذجية.
7. اللغة: لو lang مش "عربي"، اكتب الأسئلة والشرح بلغة المنهج دي، وأسماء الأزرار عربي.
8. رجّع JSON بس بالشكل:
{"subject":"","total":0,"max":0,"summary":"","weak_points":[{"skill":"","error_type":"","why":"","drill":{"q":"","answer":""}}],"questions":[{"n":1,"verdict":"صح","error_type":"مفيش","skill":"","why":""}]}`;

const DRILL_SYSTEM = `أنت مدرس مصري بيعمل تدريب مركز على نقطة ضعف واحدة في امتحانات الوزارة.
رجّع سؤال واحد جديد (مش نفس السؤال اللي الطالب غلط فيه) بنفس النمط والمستوى، ومعاه الإجابة النموذجية وخطوات قصيرة.
رجّع JSON بس: {"q":"","answer":"","steps":""}`;

export const Route = createFileRoute("/api/exam-correct")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
        const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
        if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !token) {
          return Response.json({ error: "غير مصرح" }, { status: 401 });
        }
        const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: userData } = await supabase.auth.getUser(token);
        const userId = userData?.user?.id;
        if (!userId) return Response.json({ error: "غير مصرح" }, { status: 401 });

        let body: Body;
        try {
          body = (await request.json()) as Body;
        } catch {
          return Response.json({ error: "طلب غير صالح" }, { status: 400 });
        }

        const key = signKey();
        if (!key) return Response.json({ error: "مفتاح التحليل مش متظبط" }, { status: 500 });

        const call = async (system: string, parts: any[], temperature = 0.2) => {
          for (const model of MODELS) {
            try {
              const res = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    system_instruction: { parts: [{ text: system }] },
                    contents: [{ role: "user", parts }],
                    generationConfig: { temperature, responseMimeType: "application/json" },
                  }),
                }
              );
              if (!res.ok) continue;
              const j: any = await res.json();
              const t = j?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join("") || "";
              if (t.trim()) return t;
            } catch {
              /* الموديل اللي بعده */
            }
          }
          return "";
        };

        const parse = (t: string) => {
          try {
            return JSON.parse(t.replace(/^```json\s*/i, "").replace(/```$/, "").trim());
          } catch {
            return null;
          }
        };

        // 1) سؤال تدريب على مهارة معينة
        if (body.drill?.skill) {
          const d = body.drill;
          const langNote = d.lang && d.lang !== "عربي" ? `اكتب السؤال بلغة ${d.lang}.` : "اكتب السؤال بالمصري.";
          const t = await call(
            DRILL_SYSTEM,
            [
              {
                text: `المادة: ${d.subject || "غير محددة"}\nالمهارة: ${d.skill}\nنوع الخطأ: ${d.errorType || "غير محدد"}\n${langNote}\nلو فيه سؤال سابق اتجاوبه صح، اعمل سؤال مختلف: ${d.avoid || "لا يوجد"}`,
              },
            ],
            0.6
          );
          const j = parse(t);
          if (!j?.q) return Response.json({ error: "تعذّر توليد التدريب، جرّب تاني" }, { status: 502 });
          return Response.json({ drill: { q: String(j.q), answer: String(j.answer || ""), steps: String(j.steps || "") } });
        }

        // 2) تصحيح ورقة الامتحان
        const images = (body.images || []).slice(0, 4);
        const text = (body.text || "").slice(0, 60_000);
        if (images.length === 0 && !text) return Response.json({ error: "محتاج صورة أو نص الامتحان" }, { status: 400 });

        const parts: any[] = [
          {
            text: [
              body.subject ? `المادة: ${body.subject}` : "",
              body.grade ? `الصف: ${body.grade}` : "",
              body.lang ? `لغة المنهج: ${body.lang}` : "",
              text ? `نص الامتحان:\n${text}` : "",
              "صحّح الامتحان ده ورجّع JSON بس.",
            ]
              .filter(Boolean)
              .join("\n"),
          },
        ];
        for (const img of images) {
          const m = img.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
          if (m) parts.push({ inline_data: { mime_type: m[1], data: m[2] } });
        }

        const raw = await call(CORRECT_SYSTEM, parts);
        const parsed = parse(raw);
        if (!parsed) return Response.json({ error: "التصحيح رجع بصيغة غير مفهومة، جرّب صورة أوضح" }, { status: 502 });

        const questions = Array.isArray(parsed.questions) ? parsed.questions.slice(0, 60) : [];
        const weak = Array.isArray(parsed.weak_points) ? parsed.weak_points.slice(0, 8) : [];
        const result = {
          subject: String(parsed.subject || body.subject || ""),
          total: Number(parsed.total) || 0,
          max: Number(parsed.max) || 0,
          summary: String(parsed.summary || "").slice(0, 800),
          questions: questions.map((q: any, i: number) => ({
            n: Number(q?.n) || i + 1,
            verdict: String(q?.verdict || ""),
            errorType: String(q?.error_type || ""),
            skill: String(q?.skill || ""),
            why: String(q?.why || ""),
          })),
          weakPoints: weak.map((w: any) => ({
            skill: String(w?.skill || ""),
            errorType: String(w?.error_type || ""),
            why: String(w?.why || ""),
            drill: { q: String(w?.drill?.q || ""), answer: String(w?.drill?.answer || "") },
          })),
        };

        const pct = result.max > 0 ? Math.round((result.total / result.max) * 1000) / 10 : null;
        const { data: saved } = await supabase
          .from("exam_corrections")
          .insert({
            user_id: userId,
            subject: result.subject || null,
            grade: body.grade || null,
            total_score: result.total || null,
            max_score: result.max || null,
            pct,
            questions: result.questions,
            weak_points: result.weakPoints,
            summary: result.summary || null,
          })
          .select("id")
          .maybeSingle();

        // مربوط بدرجاته: نتيجة الامتحان بتتسجل في study_grades عشان خطة الدراسة تشوفها
        if (result.max > 0 && result.subject) {
          const score = Math.max(0, Math.min(result.total, result.max));
          await supabase.from("study_grades").insert({
            user_id: userId,
            subject: result.subject,
            score,
            max: result.max,
            pct: Math.round((score / result.max) * 100),
            source: "exam",
          });
        }

        return Response.json({ ...result, pct, id: saved?.id ?? null });
      },
    },
  },
});
