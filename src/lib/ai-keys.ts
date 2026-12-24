// مفاتيح الذكاء الاصطناعي: لكل مسار مفتاحه، ولو مش موجود بيرجع للاحتياطي.
// الترتيب: الأساسي → الاحتياطي → المفتاح القديم المشترك (آخر حل).
// مهم: بنقرأ process.env.X بشكل ثابت (مش process.env[name]) عشان بيئة الوركر تدمجهم وقت البناء.
export const assistantKey = () =>
  process.env.GEMINI_KEY_ASSISTANT ||
  process.env.GEMINI_KEY_ASSISTANT_2 ||
  process.env.GEMINI_KEY_ASSISTANT_3 ||
  process.env.GEMINI_API_KEY ||
  "";

export const analysisKey = () =>
  process.env.GEMINI_KEY_ANALYSIS ||
  process.env.GEMINI_KEY_ANALYSIS_2 ||
  process.env.GEMINI_KEY_ANALYSIS_3 ||
  process.env.GEMINI_API_KEY_2 ||
  process.env.GEMINI_API_KEY ||
  "";

export const moderationKey = () =>
  process.env.GEMINI_KEY_MODERATION ||
  process.env.GEMINI_KEY_MODERATION_2 ||
  process.env.GEMINI_KEY_MODERATION_3 ||
  process.env.GEMINI_API_KEY_2 ||
  process.env.GEMINI_API_KEY ||
  "";

// مسار الإشارة (لو احتاجنا رؤية على السيرفر): المفتاحين بتوعه جاهزين
export const signKey = () =>
  process.env.GEMINI_KEY_SIGN || process.env.GEMINI_KEY_SIGN_2 || process.env.GEMINI_KEY_SIGN_3 || "";

export const groqKey = () => process.env.GROQ_API_KEY || "";

// عدّاد المفاتيح لكل مسار — أرقام بس، ولا قيمة مفتاح بتطلع منه.
// (process.env.X قراءة ثابتة زي فوق، عشان الوركر يدمجهم وقت البناء.)
const has = (v: string | undefined) => Boolean(v && v.trim());

export type KeyCount = { assistant: number; analysis: number; moderation: number; sign: number };

export const keyCounts = (): KeyCount => ({
  assistant: [
    process.env.GEMINI_KEY_ASSISTANT,
    process.env.GEMINI_KEY_ASSISTANT_2,
    process.env.GEMINI_KEY_ASSISTANT_3,
  ].filter(has).length,
  analysis: [
    process.env.GEMINI_KEY_ANALYSIS,
    process.env.GEMINI_KEY_ANALYSIS_2,
    process.env.GEMINI_KEY_ANALYSIS_3,
  ].filter(has).length,
  moderation: [
    process.env.GEMINI_KEY_MODERATION,
    process.env.GEMINI_KEY_MODERATION_2,
    process.env.GEMINI_KEY_MODERATION_3,
  ].filter(has).length,
  sign: [process.env.GEMINI_KEY_SIGN, process.env.GEMINI_KEY_SIGN_2, process.env.GEMINI_KEY_SIGN_3].filter(has)
    .length,
});

export const hasLegacyKey = () => has(process.env.GEMINI_API_KEY) || has(process.env.GEMINI_API_KEY_2);
export const hasGroqKey = () => has(process.env.GROQ_API_KEY);
