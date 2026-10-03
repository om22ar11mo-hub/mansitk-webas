import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** AI analysis of a finished quiz attempt: weak points + what to focus on (Egyptian Arabic). */
export const analyzeQuizAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ attemptId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: attempt, error } = await supabase
      .from("quiz_attempts")
      .select("*, quizzes(title, courses(title))")
      .eq("id", data.attemptId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !attempt) throw new Error("Not found");
    const { data: questions } = await supabase
      .from("quiz_questions")
      .select("id, question, options, correct_index, topic")
      .eq("quiz_id", attempt.quiz_id);

    const answers = (attempt.answers as { questionId: string; chosen: number | null }[]) ?? [];
    const lines = (questions ?? []).map((q) => {
      const a = answers.find((x) => x.questionId === q.id);
      const ok = a?.chosen === q.correct_index;
      return `- [${ok ? "صح" : "غلط"}] (${q.topic || "عام"}) ${q.question} | إجابة الطالب: ${a?.chosen != null ? q.options[a.chosen] : "ماجاوبش"} | الصح: ${q.options[q.correct_index]}`;
    });

    const quiz = attempt.quizzes as { title: string; courses: { title: string } | null } | null;
    const prompt = `اختبار "${quiz?.title}" في كورس "${quiz?.courses?.title ?? ""}". النتيجة ${attempt.score}/${attempt.total}.\n${lines.join("\n")}\n\nحلل أداء الطالب باختصار (٤-٦ سطور) بالعامية المصرية الخفيفة: نقاط القوة، نقاط الضعف بالتحديد، ويركز على إيه يراجعه. بدون مقدمات.`;

    let analysis = "";
    try {
      const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env["LOVABLE_API_KEY"]}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "google/gemini-3-flash-preview",
          messages: [
            { role: "system", content: "أنت مدرس مصري خبير بيحلل نتايج امتحانات الطلبة ويديهم نصايح عملية." },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (res.ok) {
        const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
        analysis = j.choices?.[0]?.message?.content?.trim() ?? "";
      } else {
        console.error("AI analysis failed", res.status, await res.text());
      }
    } catch (e) {
      console.error(e);
    }
    if (!analysis) {
      analysis =
        attempt.weak_topics.length > 0
          ? `راجع كويس: ${attempt.weak_topics.join("، ")}.`
          : "أداء ممتاز، كمّل كده يا بطل 🦾";
    }
    await supabase.from("quiz_attempts").update({ analysis }).eq("id", attempt.id);
    return { analysis };
  });
