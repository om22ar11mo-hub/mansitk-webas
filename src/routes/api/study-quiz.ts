// «امتحن نفسك»: بيولّد أسئلة من مادة الطالب حسب مستواه، بيصححها بالـAI،
// وبيسجّل النتيجة في سجل الدرجات عشان تدخل في شاشة التقدم.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

type Question = { q: string; choices: string[]; answer: number; why: string };
type Body = {
  action?: "start" | "grade";
  subject?: string;
  count?: number;
  minutes?: number;
  quizId?: string;
  answers?: number[];
};

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

/** عدد الأسئلة والوقت المقترحين حسب آخر درجة في المادة. */
export function suggestQuiz(pct: number | null) {
  if (pct === null) return { count: 8, minutes: 12, note: "أول امتحان — نبدأ بحجم متوسط" };
  if (pct < 50) return { count: 5, minutes: 8, note: `درجتك ${pct}% — نبدأ بأسئلة قليلة ووقت مريح` };
  if (pct < 75) return { count: 8, minutes: 12, note: `درجتك ${pct}% — حجم متوسط` };
  return { count: 12, minutes: 18, note: `درجتك ${pct}% — نكتر الأسئلة ونضغط الوقت شوية` };
}

function parseQuestions(text: string): Question[] | null {
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start < 0 || end <= start) return null;
  try {
    const raw = JSON.parse(cleaned.slice(start, end + 1)) as any[];
    const out: Question[] = [];
    for (const item of raw) {
      const q = String(item?.q || "").trim();
      const choices = Array.isArray(item?.choices) ? item.choices.slice(0, 4).map((c: any) => String(c)) : [];
      const answer = Number(item?.answer);
      if (!q || choices.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= choices.length) continue;
      out.push({ q: q.slice(0, 500), choices, answer, why: String(item?.why || "").slice(0, 300) });
    }
    return out.length > 0 ? out : null;
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/api/study-quiz")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
        // الحصص: بنستخدم مفتاح تاني لو موجود، وإلا Groq، وإلا المفتاح الأساسي
        const geminiKey = process.env.GEMINI_API_KEY_2 || process.env.GEMINI_API_KEY;
        const groqKey = process.env.GROQ_API_KEY;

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
        const action = body.action === "grade" ? "grade" : "start";

        if (action === "grade") {
          const quizId = String(body.quizId || "");
          const answers = Array.isArray(body.answers) ? body.answers.map((a) => Number(a)) : [];
          const { data: quiz } = await supabase
            .from("study_quizzes")
            .select("id, subject, questions, question_count, status")
            .eq("id", quizId)
            .maybeSingle();
          if (!quiz) return json({ error: "الامتحان مش موجود" }, 404);
          if (quiz.status === "done") return json({ error: "الامتحان ده اتصحح خلاص" }, 400);

          const questions = quiz.questions as unknown as Question[];
          let correct = 0;
          const review = questions.map((q, i) => {
            const picked = answers[i];
            const ok = picked === q.answer;
            if (ok) correct += 1;
            return {
              q: q.q,
              picked: Number.isInteger(picked) ? picked : -1,
              correct: q.answer,
              ok,
              why: q.why,
            };
          });
          const max = questions.length;
          const pct = Math.round((correct / max) * 100);

          await supabase
            .from("study_quizzes")
            .update({ answers, score: correct, max, pct, feedback: review, status: "done", finished_at: new Date().toISOString() })
            .eq("id", quizId);

          // النتيجة تدخل سجل الدرجات عشان تظهر في التقدم والخطة
          await supabase.from("study_grades").insert({
            user_id: userId,
            subject: quiz.subject,
            score: correct,
            max,
            pct,
            source: "quiz",
          });

          return json({ score: correct, max, pct, review });
        }

        // action = start
        const subject = String(body.subject || "").trim().slice(0, 60);
        if (!subject) return json({ error: "اختار المادة الأول" }, 400);
        if (!geminiKey && !groqKey) return json({ error: "توليد الأسئلة مش متاح دلوقتي" }, 503);

        const { data: gradeRows } = await supabase
          .from("study_grades")
          .select("pct, recorded_at")
          .eq("subject", subject)
          .order("recorded_at", { ascending: false })
          .limit(3);
        const lastPct = gradeRows?.[0]?.pct ?? null;
        const suggested = suggestQuiz(lastPct);

        const count = Math.max(3, Math.min(20, Math.round(Number(body.count) || suggested.count)));
        const minutes = Math.max(3, Math.min(60, Math.round(Number(body.minutes) || Math.round(count * 1.5))));

        const { data: profile } = await supabase.from("profiles").select("grade").eq("id", userId).maybeSingle();
        const { data: bookRows } = await supabase
          .from("books")
          .select("title")
          .ilike("subject", `%${subject}%`)
          .limit(8);
        const bookTitles = (bookRows ?? []).map((b) => b.title).slice(0, 8);

        const prompt = `إنت واضع امتحانات في منصة تعليم مصرية. المادة: ${subject}. الصف: ${profile?.grade || "الثاني الثانوي"}.
آخر درجة الطالب في المادة: ${lastPct === null ? "مفيش" : `${lastPct}%`}.
${bookTitles.length ? `من كتب المنصة في المادة: ${bookTitles.join(" | ")}` : ""}
اعمل ${count} سؤال اختيار من متعدد (٤ اختيارات) على منهج المادة، مستوى مناسب لدرجته.
رجّع JSON فقط: [{"q":"السؤال","choices":["أ","ب","ج","د"],"answer":0,"why":"شرح قصير للإجابة"}]
قواعد: answer رقم الاختيار الصح (0-3)، الأسئلة بالعربي ومحددة، ممنوع أسئلة عامة عن المذاكرة.`;

        try {
          const useGroq = !process.env.GEMINI_API_KEY_2 && !!groqKey;
          const res = useGroq
            ? await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: { Authorization: `Bearer ${groqKey}`, "Content-Type": "application/json" },
                body: JSON.stringify({
                  model: "openai/gpt-oss-120b",
                  temperature: 0.5,
                  response_format: { type: "json_object" },
                  messages: [
                    { role: "system", content: "ترجّع JSON بس." },
                    { role: "user", content: prompt },
                  ],
                }),
              })
            : await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${geminiKey}`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    contents: [{ role: "user", parts: [{ text: prompt }] }],
                    generationConfig: { temperature: 0.5, responseMimeType: "application/json" },
                  }),
                },
              );
          if (!res.ok) return json({ error: "تعذّر توليد الأسئلة" }, 502);
          const data = (await res.json()) as any;
          const text =
            data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join("") ||
            data?.choices?.[0]?.message?.content ||
            "";
          const questions = parseQuestions(text);
          if (!questions) return json({ error: "الأسئلة مش مفهومة" }, 502);

          const { data: saved, error: saveError } = await supabase
            .from("study_quizzes")
            .insert({
              user_id: userId,
              subject,
              question_count: questions.length,
              minutes,
              questions,
            })
            .select("id")
            .maybeSingle();
          if (saveError) return json({ error: saveError.message }, 500);

          return json({
            quizId: saved?.id ?? null,
            subject,
            minutes,
            suggested,
            questions: questions.map((q) => ({ q: q.q, choices: q.choices })),
          });
        } catch {
          return json({ error: "تعذّر توليد الأسئلة" }, 502);
        }
      },
    },
  },
});
