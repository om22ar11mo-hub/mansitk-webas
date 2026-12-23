// مساعد الدراسة الشخصي: بياخد درجات الطالب، يشوف أضعف المواد، ويطلّع جدول
// مذاكرة أسبوعي حقيقي من الذكاء الاصطناعي (نفس مفاتيح Gemini بتاعة أبو العريف).
// لو الذكاء الاصطناعي وقع، بنبني خطة حقيقية من نفس الدرجات بقواعد واضحة —
// مش بيانات وهمية، نفس المدخلات ونفس منطق الأولويات.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

type Grade = { subject?: string; score?: number; max?: number };

type Body = {
  grades?: Grade[];
  hoursPerDay?: number;
  daysPerWeek?: number;
};

const DAYS = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];

type PlanItem = { subject: string; minutes: number; task: string };
type PlanDay = { day: string; items: PlanItem[] };
type Plan = { focus: string; headline: string; days: PlanDay[]; tips: string[] };

function jsonResponse(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function cleanGrades(raw: Grade[]) {
  const out: { subject: string; score: number; max: number; pct: number }[] = [];
  for (const g of raw.slice(0, 20)) {
    const subject = String(g?.subject || "").trim().slice(0, 60);
    const score = Number(g?.score);
    const max = Number(g?.max);
    if (!subject || !Number.isFinite(score) || !Number.isFinite(max) || max <= 0) continue;
    const clamped = Math.max(0, Math.min(score, max));
    out.push({ subject, score: clamped, max, pct: Math.round((clamped / max) * 100) });
  }
  return out;
}

/** خطة مبنية على نفس الدرجات: كل ما المادة أضعف، خدت وقت أكتر. */
function rulePlan(
  grades: { subject: string; score: number; max: number; pct: number }[],
  hoursPerDay: number,
  daysPerWeek: number,
): Plan {
  const sorted = [...grades].sort((a, b) => a.pct - b.pct);
  const focus = sorted[0];
  const totalMinutes = Math.round(hoursPerDay * 60);
  const weakest = sorted.slice(0, Math.min(3, sorted.length));
  const weightSum = weakest.reduce((sum, g) => sum + (100 - g.pct) + 10, 0) || 1;

  const days: PlanDay[] = [];
  for (let d = 0; d < Math.max(1, Math.min(daysPerWeek, 7)); d++) {
    const items: PlanItem[] = [];
    let left = totalMinutes;
    weakest.forEach((g, i) => {
      const share = Math.max(
        15,
        Math.round((totalMinutes * ((100 - g.pct) + 10)) / weightSum) - (i === 0 ? 0 : 5),
      );
      const minutes = Math.min(share, left);
      if (minutes < 10) return;
      left -= minutes;
      items.push({
        subject: g.subject,
        minutes,
        task:
          i === 0
            ? `مراجعة ${g.subject} من الأول: المفاهيم اللي وقعت فيها في الامتحان، وبعدها حل ٥ أسئلة`
            : `تدريب مركّز على ${g.subject}: أسئلة على الجزء اللي جبت فيه أقل درجة`,
      });
    });
    if (items.length === 0 && sorted[0]) {
      items.push({ subject: sorted[0].subject, minutes: totalMinutes, task: "مراجعة عامة" });
    }
    days.push({ day: DAYS[d % 7], items });
  }

  return {
    focus: focus?.subject ?? "مادة واحدة",
    headline: focus
      ? `أضعف مادة عندك ${focus.subject} (${focus.pct}%) — الخطة بتبدأ بيها كل يوم`
      : "محتاج تدخل درجاتك الأول",
    days,
    tips: [
      "ابدأ بأصعب مادة وإنت فايق، وسيب السهل لآخر اليوم.",
      "١٠ دقايق مراجعة سريعة تاني يوم الصبح بتثبّت اللي ذاكرته.",
    ],
  };
}

function parsePlan(text: string): Plan | null {
  const cleaned = text
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const raw = JSON.parse(cleaned.slice(start, end + 1)) as any;
    if (!raw || !Array.isArray(raw.days) || raw.days.length === 0) return null;
    const days: PlanDay[] = raw.days.slice(0, 7).map((d: any, i: number) => ({
      day: String(d?.day || DAYS[i % 7]).slice(0, 20),
      items: Array.isArray(d?.items)
        ? d.items.slice(0, 6).map((it: any) => ({
            subject: String(it?.subject || "").slice(0, 60),
            minutes: Math.max(10, Math.min(240, Number(it?.minutes) || 45)),
            task: String(it?.task || "").slice(0, 240),
          }))
        : [],
    }));
    if (!days.some((d) => d.items.length > 0)) return null;
    return {
      focus: String(raw.focus || "").slice(0, 60),
      headline: String(raw.headline || "").slice(0, 240),
      days,
      tips: Array.isArray(raw.tips) ? raw.tips.slice(0, 4).map((t: any) => String(t).slice(0, 200)) : [],
    };
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/api/study-plan")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
        const geminiKey = process.env.GEMINI_API_KEY;

        const authHeader = request.headers.get("authorization") || "";
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
        if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !token) {
          return jsonResponse({ error: "غير مصرح" }, 401);
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: userData, error: userError } = await supabase.auth.getUser(token);
        const userId = userData?.user?.id;
        if (userError || !userId) return jsonResponse({ error: "غير مصرح" }, 401);

        let body: Body = {};
        try {
          body = (await request.json()) as Body;
        } catch {
          return jsonResponse({ error: "طلب غير صالح" }, 400);
        }

        const grades = cleanGrades(body.grades || []);
        if (grades.length === 0) return jsonResponse({ error: "محتاج درجة مادة واحدة على الأقل" }, 400);

        const hoursPerDay = Math.max(0.5, Math.min(10, Number(body.hoursPerDay) || 2));
        const daysPerWeek = Math.max(1, Math.min(7, Math.round(Number(body.daysPerWeek) || 6)));

        const { data: profile } = await supabase
          .from("profiles")
          .select("name, grade")
          .eq("id", userId)
          .maybeSingle();

        let plan: Plan | null = null;
        let source: "ai" | "rules" = "rules";

        if (geminiKey) {
          const lines = grades
            .map((g) => `- ${g.subject}: ${g.score} من ${g.max} (${g.pct}%)`)
            .join("\n");
          const prompt = `إنت مساعد دراسي في منصة تعليم مصرية. اسم الطالب: ${profile?.name || "طالب"}. الصف: ${profile?.grade || "غير محدد"}.
درجاته:
${lines}
عنده ${hoursPerDay} ساعة مذاكرة في اليوم، و${daysPerWeek} أيام في الأسبوع.

اعمل خطة أسبوعية واقعية تركّز على أضعف المواد (كل ما النسبة أقل، الوقت أكتر)، وقسّم الوقت على ${daysPerWeek} أيام.
رجّع JSON فقط بالشكل ده بالحرف:
{"focus":"اسم أضعف مادة","headline":"سطر واحد يشرح ليه دي أضعف مادة وإيه هدف الخطة","days":[{"day":"السبت","items":[{"subject":"اسم المادة","minutes":60,"task":"مهمة محددة قابلة للتنفيذ"}]}],"tips":["نصيحة قصيرة","نصيحة قصيرة"]}
قواعد: minutes رقم صحيح بين 15 و 180، مجموع اليوم حوالي ${Math.round(hoursPerDay * 60)} دقيقة، والمهام بالعربي ومحددة (مش كلام عام).`;

          try {
            const res = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${geminiKey}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  contents: [{ role: "user", parts: [{ text: prompt }] }],
                  generationConfig: { temperature: 0.4, responseMimeType: "application/json" },
                }),
              },
            );
            if (res.ok) {
              const data = (await res.json()) as any;
              const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join("") || "";
              const parsed = parsePlan(text);
              if (parsed) {
                plan = parsed;
                source = "ai";
              }
            }
          } catch {
            // منكمل بالخطة المبنية على القواعد
          }
        }

        if (!plan) plan = rulePlan(grades, hoursPerDay, daysPerWeek);

        const { data: saved, error: saveError } = await supabase
          .from("study_plans")
          .insert({
            user_id: userId,
            grades,
            hours_per_day: hoursPerDay,
            days_per_week: daysPerWeek,
            focus_subject: plan.focus,
            plan,
            source,
          })
          .select("id, created_at")
          .maybeSingle();

        return jsonResponse({
          plan,
          source,
          grades,
          id: saved?.id ?? null,
          createdAt: saved?.created_at ?? null,
          saveError: saveError?.message ?? null,
        });
      },
    },
  },
});
