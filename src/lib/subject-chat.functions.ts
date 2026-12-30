// دردشة المواد: الطالب بيشرح للمساعد اللي فهمه، والمساعد يصحح ويشرح.
// المفاتيح لسه مش موجودة، فلو مش متاح بنرجّع unavailable وبنحفظ كلام الطالب عادي.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FeatureUnavailable, askAI, systemPrompt, type StudentProfile, type Turn } from "@/lib/ai/provider.server";

const JOB = [
  "أنت مساعد مادة في منصة تعليمية مصرية لطلاب الثانوي.",
  "الطالب بيشرح لك اللي فهمه في المادة، فاسمع ليه: صحّح الغلط بلطف، وكمّل الناقص في نقاط قصيرة، وامدح اللي صح.",
  "لو كلامه غلط في حاجة أساسية اشرحها من الأول بمثال بسيط.",
  "خليك مختصر: من ٣ لـ٨ أسطر، من غير ماركداون ولا جداول.",
  "لو السؤال تبع مادة دراسية تانية (مش المادة الحالية)، ما تجاوبش عليه، ورد بالسطر ده بس من غير أي كلام تاني: [[مادة: اسم المادة]]",
].join("\n");

export const askSubject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        subject: z.string().trim().min(1).max(80),
        text: z.string().trim().max(4000).optional().default(""),
        audioBase64: z.string().max(8_000_000).optional(),
        audioMime: z.string().max(60).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const text = data.text.trim();
    const hasAudio = Boolean(data.audioBase64);

    // كلام الطالب بيتسجل دايمًا، حتى لو المساعد مش متاح.
    await supabase.from("subject_chat_messages").insert({
      user_id: userId,
      subject: data.subject,
      role: "user",
      text: text || (hasAudio ? "🎙️ شرح بالصوت" : ""),
    } as never);

    const { data: prof } = await (
      supabase.from("profiles") as unknown as { select: (c: string) => any }
    )
      .select("name, religion, age, grade, track, study_path")
      .eq("id", userId)
      .maybeSingle();

    const profile: StudentProfile = {
      name: prof?.name ?? null,
      religion: prof?.religion ?? null,
      age: prof?.age ?? null,
      grade: prof?.grade ?? null,
      track: prof?.track ?? null,
      path: prof?.study_path ?? null,
    };

    const { data: history } = await supabase
      .from("subject_chat_messages")
      .select("role, text")
      .eq("user_id", userId)
      .eq("subject", data.subject)
      .order("created_at", { ascending: false })
      .limit(12);

    const turns: Turn[] = (history ?? [])
      .slice()
      .reverse()
      .slice(0, -1) // آخر رسالة هي اللي بنبعتها تحت
      .map((m) => ({
        role: m.role === "assistant" ? ("model" as const) : ("user" as const),
        text: String(m.text ?? ""),
      }));

    const last: Turn = {
      role: "user",
      text: text || undefined,
      audio: hasAudio ? { mimeType: data.audioMime || "audio/wav", base64: data.audioBase64 as string } : undefined,
    };

    try {
      const reply = await askAI("subject", systemPrompt(profile, `${JOB}\nالمادة الحالية: ${data.subject}.`), [
        ...turns,
        last,
      ]);
      const clean = reply.trim();
      if (clean) {
        await supabase.from("subject_chat_messages").insert({
          user_id: userId,
          subject: data.subject,
          role: "assistant",
          text: clean,
        } as never);
      }
      return { unavailable: false, reply: clean };
    } catch (err) {
      if (err instanceof FeatureUnavailable) {
        return { unavailable: true, reply: null };
      }
      console.warn("subject chat failed", err);
      return { unavailable: false, reply: null };
    }
  });
