import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** AI analysis of a finished quiz attempt, grounded in the course content (Egyptian Arabic). */
export const analyzeQuizAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ attemptId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: attempt, error } = await supabase
      .from("quiz_attempts")
      .select("*, quizzes(title, course_id, courses(title, description, youtube_links(name, subject)))")
      .eq("id", data.attemptId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !attempt) throw new Error("Not found");
    if (attempt.analysis) return { analysis: attempt.analysis };

    const quiz = attempt.quizzes as {
      title: string;
      course_id: string;
      courses: { title: string; description: string | null; youtube_links: { name: string; subject: string } | null } | null;
    } | null;

    const [{ data: questions }, { data: lessons }, { data: files }] = await Promise.all([
      supabase.from("quiz_questions").select("id, question, options, correct_index, topic").eq("quiz_id", attempt.quiz_id).order("position"),
      supabase.from("course_videos").select("position, videos(title)").eq("course_id", quiz?.course_id ?? "").order("position"),
      supabase.from("materials").select("title").eq("course_id", quiz?.course_id ?? ""),
    ]);

    const answers = (attempt.answers as { questionId: string; chosen: number | null }[]) ?? [];
    const lines = (questions ?? []).map((q, i) => {
      const a = answers.find((x) => x.questionId === q.id);
      const ok = a?.chosen === q.correct_index;
      return `${i + 1}. [${ok ? "صح" : "غلط"}] (الموضوع: ${q.topic || "غير محدد"}) ${q.question}\n   إجابة الطالب: ${a?.chosen != null ? q.options[a.chosen] : "ماجاوبش"} | الإجابة الصح: ${q.options[q.correct_index]}`;
    });
    const lessonTitles = (lessons ?? [])
      .map((l, i) => (l.videos as { title: string } | null)?.title && `المحاضرة ${i + 1}: ${(l.videos as { title: string }).title}`)
      .filter(Boolean);

    const prompt = `المادة: ${quiz?.courses?.youtube_links?.subject ?? ""} — المدرس: ${quiz?.courses?.youtube_links?.name ?? ""}
الكورس: "${quiz?.courses?.title ?? ""}"
وصف الكورس: ${quiz?.courses?.description || "مفيش"}
محاضرات الكورس:
${lessonTitles.join("\n") || "مفيش"}
ملفات الكورس: ${(files ?? []).map((f) => f.title).join("، ") || "مفيش"}

الامتحان: "${quiz?.title}" — النتيجة ${attempt.score}/${attempt.total}
الأسئلة وإجابات الطالب:
${lines.join("\n")}

المطلوب: افهم كل سؤال بيتكلم عن أنهي فكرة/جزء في المادة، واربطه بالمحاضرة أو الملف المناسب من الكورس لو ينفع. اكتب تحليل بالعامية المصرية الخفيفة بالشكل ده بالظبط:
🎯 تقييم عام: سطر واحد.
💪 نقاط قوتك: الأفكار اللي جاوبها صح (اذكر الفكرة نفسها مش رقم السؤال بس).
⚠️ محتاج تراجع: لكل غلطة، اشرح الفكرة باختصار وليه الإجابة الصح هي الصح، وراجعها في أنهي محاضرة/ملف.
📌 خطة مذاكرة: ٢-٣ خطوات عملية.
بدون مقدمات، ومن غير ما تخترع معلومات مش في الأسئلة أو الكورس.`;

    let analysis = "";
    try {
      const res = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env["LOVABLE_API_KEY"]}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "openai/gpt-6-astra",
          reasoning: { effort: "low" },
          instructions: "أنت مدرس مصري خبير في المادة، بتحلل نتيجة امتحان الطالب بدقة بناءً على محتوى الكورس والأسئلة، وبتديله نصايح عملية ومحددة.",
          input: prompt,
        }),
      });
      if (res.ok) {
        const j = (await res.json()) as { output_text?: string; output?: { content?: { text?: string }[] }[] };
        analysis = (j.output_text ?? j.output?.flatMap((o) => o.content ?? []).map((c) => c.text ?? "").join("") ?? "").trim();
      } else {
        console.error("AI analysis failed", res.status, await res.text());
      }
    } catch (e) {
      console.error(e);
    }
    if (!analysis) {
      return {
        analysis:
          attempt.weak_topics.length > 0 ? `راجع كويس: ${attempt.weak_topics.join("، ")}.` : "أداء ممتاز، كمّل كده يا بطل 🦾",
      };
    }
    await supabase.from("quiz_attempts").update({ analysis }).eq("id", attempt.id);
    return { analysis };
  });
