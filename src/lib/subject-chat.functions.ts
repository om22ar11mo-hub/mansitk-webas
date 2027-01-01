// دردشة المواد: الطالب بيشرح للمساعد اللي فهمه، والمساعد يصحح ويشرح.
// المفاتيح لسه مش موجودة، فلو مش متاح بنرجّع unavailable وبنحفظ كلام الطالب عادي.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FeatureUnavailable, askAI, matePrompt, systemPrompt, type StudentProfile, type Turn } from "@/lib/ai/provider.server";

const MATE = "الزميل";
const MAX_WARNINGS = 3;

const JOB = [
  "أنت مساعد مادة في منصة تعليمية مصرية لطلاب الثانوي.",
  "الطالب بيشرح لك اللي فهمه في المادة، فاسمع ليه: صحّح الغلط بلطف، وكمّل الناقص في نقاط قصيرة، وامدح اللي صح.",
  "لو كلامه غلط في حاجة أساسية اشرحها من الأول بمثال بسيط.",
  "خليك مختصر: من ٣ لـ٨ أسطر، من غير ماركداون ولا جداول.",
  "لو السؤال تبع مادة دراسية تانية (مش المادة الحالية)، ما تجاوبش عليه، ورد بالسطر ده بس من غير أي كلام تاني: [[مادة: اسم المادة]]",
  "لو الطالب طلب شرح أو حل، اعملها حل عملي متدرّج خطوة بخطوة (أرقام/مثال محسوب)، مش كلام عام ولا رد جاهز.",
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
        audioPath: z.string().max(300).optional(),
        ask: z.boolean().optional().default(false),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const text = data.text.trim();
    const hasAudio = Boolean(data.audioBase64);
    const isMate = data.subject === MATE;

    // تحذيرات الألفاظ: ٣ تحذيرات بتوقف دردشة المساعدين بس — الحساب بيفضل شغال.
    const { count: warnings } = await supabase
      .from("ai_warnings")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);
    if ((warnings ?? 0) >= MAX_WARNINGS) {
      return { unavailable: false, reply: null, warning: "دردشة المساعدين اتوقفت بعد ٣ تحذيرات. كلّم الإدارة." };
    }

    if (isMate && data.ask) {
      // الزميل بيسأل مرة كل ١٢ ساعة بالكتير
      const { data: last } = await supabase
        .from("subject_chat_messages")
        .select("created_at")
        .eq("user_id", userId)
        .eq("subject", MATE)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (last?.created_at && Date.now() - new Date(last.created_at).getTime() < 12 * 3600_000) {
        return { unavailable: false, reply: null, note: "الزميل سأل قريب — كمّل شرحك وهو هيرد." };
      }
    }

    // كلام الطالب بيتسجل دايمًا، حتى لو المساعد مش متاح.
    await supabase.from("subject_chat_messages").insert({
      user_id: userId,
      subject: data.subject,
      role: "user",
      text: text || (hasAudio ? "🎙️ شرح بالصوت" : ""),
      audio_path: data.audioPath && data.audioPath.startsWith(`${userId}/`) ? data.audioPath : null,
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
      let system = systemPrompt(profile, `${JOB}\nالمادة الحالية: ${data.subject}.`);
      if (isMate) {
        // الزميل لازم يعرف كل مواد الطالب (من صفه ومساره) مش بس اللي فتحها
        const names = new Set<string>();
        const { data: mine } = await supabase.from("subject_chats").select("subject").eq("user_id", userId);
        for (const row of (mine ?? []) as { subject: string }[]) if (row.subject) names.add(row.subject);
        const { data: studied } = await supabase.from("study_subjects").select("subject").eq("user_id", userId);
        for (const row of (studied ?? []) as { subject: string }[]) if (row.subject) names.add(row.subject);
        if (profile.grade) {
          const { data: books } = await supabase
            .from("books")
            .select("subject")
            .eq("grade", profile.grade)
            .limit(1000);
          for (const row of (books ?? []) as { subject: string | null }[]) if (row.subject) names.add(row.subject);
        }
        system = matePrompt(profile, Array.from(names).slice(0, 14));
      }
      const askTurn: Turn = isMate && data.ask ? { role: "user", text: "اسألني سؤال جديد" } : last;
      const reply = await askAI(isMate ? "companion" : "subject", system, [...turns, askTurn]);
      const clean = reply.trim();
      // الموديل بيعلّم الشتيمة بـ[[إساءة]] — بنحولها لتحذير بدل ما تتحفظ كرد
      if (clean.includes("[[إساءة]]")) {
        await supabase.from("ai_warnings").insert({ user_id: userId, subject: data.subject } as never);
        const n = (warnings ?? 0) + 1;
        return {
          unavailable: false,
          reply: null,
          warning:
            n >= MAX_WARNINGS
              ? "دي المرة التالتة — دردشة المساعدين اتوقفت. كلّم الإدارة."
              : `تحذير ${n} من ${MAX_WARNINGS}: خلّي كلامك محترم.`,
        };
      }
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
