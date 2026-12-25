// «امتحن نفسك»: بيولّد أسئلة من مادة الطالب حسب مستواه، بيصححها بالـAI،
// وبيسجّل النتيجة في سجل الدرجات عشان تدخل في شاشة التقدم.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { analysisKey } from "@/lib/ai-keys";

type Question = {
  type: "mcq" | "essay";
  q: string;
  choices: string[];
  answer: number;
  why: string;
  model?: string;
  keyPoints?: string[];
  /** مصدر السؤال من كتب المكتبة: اسم الكتاب ورقم الصفحة */
  source?: { book: string; page: number | null } | null;
};
type Body = {
  action?: "start" | "grade";
  subject?: string;
  count?: number;
  minutes?: number;
  quizId?: string;
  answers?: number[];
};


/** بيسأل Gemini الأول، ولو وقع بيروح Groq — عشان جروك يبقى احتياطي بس. */
async function aiJson(prompt: string, temperature: number): Promise<string> {
  const geminiKey = analysisKey();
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

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

/** عدد الأسئلة والوقت المقترحين حسب آخر درجة في المادة. */
export function suggestQuiz(pct: number | null) {
  // أقل حاجة ٢٠ سؤال لكل المستويات، وأكتر للمستوى الأعلى
  if (pct === null) return { count: 20, minutes: 30, note: "أول امتحان — ٢٠ سؤال" };
  if (pct < 50) return { count: 20, minutes: 30, note: `درجتك ${pct}% — ٢٠ سؤال بوقت مريح` };
  if (pct < 75) return { count: 24, minutes: 36, note: `درجتك ${pct}% — ٢٤ سؤال` };
  return { count: 30, minutes: 45, note: `درجتك ${pct}% — ٣٠ سؤال بوقت مضغوط` };
}

/** نص عربي سليم: بنرفض اللي فيه حروف تالفة طلعت من استخراج PDF. */
function cleanText(t: string) {
  const str = String(t || "");
  if (!str.trim()) return "";
  const allowed = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF a-zA-Z0-9\s.,:;!?()\[\]{}\-–—+*/=%°#&'"«»؟،؛…٠-٩]/g;
  const kept = (str.match(allowed) || []).length;
  if (kept / str.length < 0.985) return "";
  return str.trim();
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
      if (!q) continue;
      const type = String(item?.type || "").toLowerCase() === "essay" ? "essay" : "mcq";
      if (type === "essay") {
        out.push({
          type: "essay",
          q: q.slice(0, 600),
          choices: [],
          answer: -1,
          why: String(item?.why || "").slice(0, 400),
          model: String(item?.model || "").slice(0, 800),
          keyPoints: Array.isArray(item?.keyPoints) ? item.keyPoints.slice(0, 6).map((k: any) => String(k).slice(0, 200)) : [],
        });
        continue;
      }
      const rawChoices: string[] = Array.isArray(item?.choices)
        ? item.choices.slice(0, 6).map((c: any) => String(c ?? "").trim())
        : [];
      const rawAnswer = Number(item?.answer);
      // بنشيل أي اختيار فاضي (الموديل ساعات بيرجّع خيارات فاضية) وبنعيد ترتيب الإجابة
      const kept: { text: string; wasAnswer: boolean }[] = [];
      rawChoices.forEach((text, idx) => {
        if (!text) return;
        kept.push({ text: text.slice(0, 200), wasAnswer: idx === rawAnswer });
      });
      const uniq = kept.filter((c, i) => kept.findIndex((x) => x.text === c.text) === i);
      const answer = uniq.findIndex((c) => c.wasAnswer);
      // لازم ٣ اختيارات على الأقل، والإجابة الصح موجودة بينهم
      if (uniq.length < 3 || answer < 0) continue;
      out.push({
        type: "mcq",
        q: q.slice(0, 500),
        choices: uniq.map((c) => c.text),
        answer,
        why: String(item?.why || "").slice(0, 300),
      });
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
        const geminiKey = analysisKey();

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
          const answers = Array.isArray(body.answers) ? (body.answers as (number | string)[]) : [];
          const { data: quiz } = await supabase
            .from("study_quizzes")
            .select("id, subject, questions, question_count, status")
            .eq("id", quizId)
            .maybeSingle();
          if (!quiz) return json({ error: "الامتحان مش موجود" }, 404);
          if (quiz.status === "done") return json({ error: "الامتحان ده اتصحح خلاص" }, 400);

          const questions = quiz.questions as unknown as Question[];

          // اختيار من متعدد: تصحيح دقيق. مقالي: الذكاء الاصطناعي بيصحح بميزان متسامح.
          const mcqResults = questions.map((q, i) => {
            if (q.type === "essay") return null;
            const picked = Number(answers[i]);
            return { picked: Number.isInteger(picked) ? picked : -1, ok: picked === q.answer };
          });
          const mcqCorrect = mcqResults.filter((r) => r?.ok).length;

          const essayIdx = questions.map((q, i) => (q.type === "essay" ? i : -1)).filter((i) => i >= 0);
          const essayScores: Record<number, { score: number; feedback: string }> = {};

          if (essayIdx.length > 0 && geminiKey) {
            const payload = essayIdx.map((i) => ({
              index: i,
              question: questions[i].q,
              model: questions[i].model || "",
              keyPoints: questions[i].keyPoints || [],
              student: String(answers[i] ?? "").slice(0, 1500),
            }));
            const gradePrompt = `إنت مصحح في منصة مصرية. صحح إجابات مقالية بميزان متسامح بس دقيق:
- لو الإجابة فيها الفكرة الأساسية أو قريبة من النموذج → الدرجة كاملة 1.
- لو فيها جزء من الفكرة → 0.5.
- لو فاضية أو غلط تمامًا → 0.
- متخصمش على الأسلوب أو الخطأ اللغوي البسيط.
رجّع JSON فقط: [{"index":0,"score":1,"feedback":"سطر يوضح ليه"}]
الأسئلة والإجابات: ${JSON.stringify(payload)}`;
            try {
              const text = await aiJson(gradePrompt, 0.2);
              if (text.trim()) {
                const arr = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
                for (const item of arr) {
                  const idx = Number(item?.index);
                  const sc = Number(item?.score);
                  if (!Number.isInteger(idx)) continue;
                  essayScores[idx] = {
                    score: Number.isFinite(sc) ? Math.max(0, Math.min(1, sc)) : 0,
                    feedback: String(item?.feedback || "").slice(0, 300),
                  };
                }
              }
            } catch {
              // لو التصحيح المقالي فشل، بنحسبه صفر ونكمّل
            }
          }

          const essayTotal = essayIdx.reduce((sum, i) => sum + (essayScores[i]?.score ?? 0), 0);
          const score = Math.round((mcqCorrect + essayTotal) * 2) / 2;
          const max = questions.length;
          const pct = Math.round((score / max) * 100);

          const review = questions.map((q, i) => {
            if (q.type === "essay") {
              const g = essayScores[i];
              return {
                type: "essay",
                q: q.q,
                answer: String(answers[i] ?? ""),
                model: q.model || "",
                ok: (g?.score ?? 0) >= 1,
                partial: (g?.score ?? 0) > 0 && (g?.score ?? 0) < 1,
                score: g?.score ?? 0,
                why: g?.feedback || q.why || "",
              };
            }
            const r = mcqResults[i]!;
            return {
              type: "mcq",
              q: q.q,
              picked: r.picked,
              correct: q.answer,
              ok: r.ok,
              why: q.why,
            };
          });

          await supabase
            .from("study_quizzes")
            .update({ answers, score, max, pct, feedback: review, status: "done", finished_at: new Date().toISOString() })
            .eq("id", quizId);

          // النتيجة تدخل سجل الدرجات عشان تظهر في التقدم والخطة
          await supabase.from("study_grades").insert({
            user_id: userId,
            subject: quiz.subject,
            score,
            max,
            pct,
            source: "quiz",
          });

          return json({ score, max, pct, review });
        }

        // action = start
        const subject = String(body.subject || "").trim().slice(0, 60);
        if (!subject) return json({ error: "اختار المادة الأول" }, 400);
        if (!geminiKey && !process.env.GROQ_API_KEY) return json({ error: "توليد الأسئلة مش متاح دلوقتي" }, 503);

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

        // ١) الأسئلة من بنك كتب المكتبة الأول (أسئلة موجودة فعلًا في الكتاب ومربوطة بصفحتها)
        const { data: mySubject } = await supabase
          .from("study_subjects")
          .select("scope, unit")
          .eq("subject", subject)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        const wantedUnit = mySubject?.scope === "unit" ? (mySubject.unit as string | null) : null;

        let bankQuestions: Question[] = [];
        {
          let q = supabase
            .from("book_questions")
            .select("book_title, page, question, choices, answer, why, unit")
            .ilike("subject", `%${subject}%`)
            .limit(200);
          if (wantedUnit) q = q.eq("unit", wantedUnit);
          const { data: bankRows } = await q;
          const rows = (bankRows ?? []) as {
            book_title: string;
            page: number | null;
            question: string;
            choices: string[];
            answer: number;
            why: string | null;
          }[];
          // ترتيب عشوائي عشان كل امتحان يختلف
          const shuffled = rows
            .map((r) => ({ r, k: Math.random() }))
            .sort((a, b) => a.k - b.k)
            .map((x) => x.r);
          const seen = new Set<string>();
          for (const r of shuffled) {
            const qText = cleanText(String(r.question || ""));
            if (!qText) continue;
            const norm = qText.replace(/[\s\u0640]+/g, "").slice(0, 80);
            if (seen.has(norm)) continue;
            seen.add(norm);
            const choices = (Array.isArray(r.choices) ? r.choices : [])
              .map((c) => cleanText(String(c || "")))
              .filter(Boolean);
            if (choices.length < 3) continue;
            const answer = Number(r.answer);
            if (!Number.isInteger(answer) || answer < 0 || answer >= choices.length) continue;
            bankQuestions.push({
              type: "mcq",
              q: qText,
              choices,
              answer,
              why: String(r.why || "").slice(0, 300),
              source: { book: r.book_title, page: r.page ?? null },
            });
            if (bankQuestions.length >= count) break;
          }
        }

        // ٢) اللي ناقص يتكمّل توليد من المنهج (وبنعلّمه إنه مش من كتاب)
        const needFromAi = Math.max(0, count - bankQuestions.length);

        const prompt = `إنت واضع امتحانات في منصة تعليم مصرية. المادة: ${subject}. الصف: ${profile?.grade || "الثاني الثانوي"}.
آخر درجة الطالب في المادة: ${lastPct === null ? "مفيش" : `${lastPct}%`}.
${bookTitles.length ? `من كتب المنصة في المادة: ${bookTitles.join(" | ")}` : ""}
اعمل ${needFromAi} سؤال على منهج المادة، بنفس توزيع ورقة امتحان البكالوريا: حوالي ٧٥٪ اختيار من متعدد و٢٥٪ أسئلة مقالية (${Math.max(2, Math.round(needFromAi * 0.25))} مقالي).
مستوى الصعوبة مناسب لدرجته (${lastPct === null ? "مفيش درجة سابقة" : `${lastPct}%`}) — كل ما درجته أعلى، أسئلة أعمق وأكتر تحليل.
رجّع JSON فقط بالشكل:
[{"type":"mcq","q":"السؤال","choices":["أ","ب","ج","د"],"answer":0,"why":"شرح قصير"},
 {"type":"essay","q":"السؤال المقالي","model":"الإجابة النموذجية المختصرة","keyPoints":["نقطة أساسية","نقطة أساسية"],"why":"إيه اللي المفروض يتركز عليه"}]
قواعد: answer رقم الاختيار الصح (0-3)، الأسئلة بالعربي ومحددة وعلى المنهج، ممنوع أسئلة عامة عن المذاكرة.`;

        let questions: Question[] | null = bankQuestions.length ? [...bankQuestions] : null;
        try {
          if (needFromAi > 0) {
          // الموديل بيرجّع عدد أقل من المطلوب ساعات — بنعيد المحاولة لحد ٣ مرات
          const aiQuestions = parseQuestions(await aiJson(prompt, 0.5));
          const generated: Question[] = aiQuestions ? [...aiQuestions] : [];
          for (let attempt = 0; attempt < 2 && generated.length < needFromAi; attempt += 1) {
            const missing = needFromAi - generated.length;
            const more = parseQuestions(
              await aiJson(
                `${prompt}

مهم: إنت رجّعت ${questions?.length ?? 0} سؤال بس. اعمل ${missing} سؤال إضافي جديد (مش مكرر) بنفس القواعد، ورجّع JSON بمصفوفة الأسئلة الإضافية بس.`,
                0.6,
              ),
            );
            if (more?.length) generated.push(...more);
          }
          questions = [...(questions ?? []), ...generated];
          }
          if (!questions || questions.length === 0) return json({ error: "الأسئلة مش مفهومة" }, 502);
          if (questions.length > count) questions = questions.slice(0, count);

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
            questions: questions.map((q) => ({ type: q.type, q: q.q, choices: q.choices, source: q.source ?? null })),
          });
        } catch {
          return json({ error: "تعذّر توليد الأسئلة" }, 502);
        }
      },
    },
  },
});
