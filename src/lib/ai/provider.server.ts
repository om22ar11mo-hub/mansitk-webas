// المكان الوحيد اللي بيكلّم مزود الذكاء الاصطناعي للشغل الجديد (المواد والزميل).
// للسيرفر فقط: المفاتيح ما توصلش للمتصفح، ومفيش أي مفتاح مكتوب في الكود.
//
// مفاتيح الميزات الجديدة ليها أماكن مخصصة (واحدة أساسية + احتياطية لكل ميزة):
//   GEMINI_KEY_SUBJECT / GEMINI_KEY_SUBJECT_2
//   GEMINI_KEY_COMPANION / GEMINI_KEY_COMPANION_2
// بتتحط بأمر: npx wrangler secret put GEMINI_KEY_SUBJECT --name www
//
// لحد ما المفاتيح دي تتحط، الميزة بترجع «مش متاحة» بهدوء ومابتنكسرش،
// ومابنستعملش مفاتيح المنصة القديمة (أبو العريف) إلا لو اتقالنا صراحةً
// عبر AI_ALLOW_LEGACY_KEY=1.
//
// ملاحظة مهمة: process.env.X بتتقرأ بشكل ثابت (مش process.env[name]) لأن
// الوركر بيدمج المتغيرات وقت البناء.
import { assistantKey } from "@/lib/ai-keys";
import { vocativeFor } from "@/lib/tracks";

export type Feature = "subject" | "companion" | "general";
export type Turn = { role: "user" | "model"; text?: string; audio?: { mimeType: string; base64: string } };
export type StudentProfile = {
  name?: string | null;
  religion?: string | null;
  age?: number | null;
  grade?: string | null;
  track?: string | null;
  path?: string | null;
};

// موديلات كل مساعد حسب تقرير ٢٧/١٢: لايت افتراضي وفلاش للصعب في المواد،
// وجيمّا ٤ للزميل/الدراسة (حصة يومية أكبر بكتير). لو الأول رجّع خطأ بنجرب اللي بعده.
const MODELS: Record<Feature, string[]> = {
  // الاسم المقترح في التقرير الأول، وبعده أسماء الموديلات المتأكدة على المنصة
  subject: ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3-flash-preview"],
  companion: ["gemma-4-26b-a4b", "gemini-flash-lite-latest"],
  general: ["gemini-flash-lite-latest"],
};

// كل مساعد ليه ٣ مفاتيح (أساسي + بديلين) وكل واحد على project مختلف،
// والكود بيجرّبهم بالترتيب لو الأول خلص أو فشل.
const subjectKeys = () =>
  [process.env.GEMINI_KEY_SUBJECT, process.env.GEMINI_KEY_SUBJECT_2, process.env.GEMINI_KEY_SUBJECT_3].filter(
    (v): v is string => Boolean(v && v.trim()),
  );
const companionKeys = () =>
  [process.env.GEMINI_KEY_COMPANION, process.env.GEMINI_KEY_COMPANION_2, process.env.GEMINI_KEY_COMPANION_3].filter(
    (v): v is string => Boolean(v && v.trim()),
  );
const generalKeys = () =>
  [process.env.GEMINI_KEY_GENERAL, process.env.GEMINI_KEY_GENERAL_2, process.env.GEMINI_KEY_GENERAL_3].filter(
    (v): v is string => Boolean(v && v.trim()),
  );

// الرجوع لمفتاح المنصة القديم: مقفول افتراضيًا، وبيتفتح بس بأمر صريح.
const allowLegacy = () => process.env.AI_ALLOW_LEGACY_KEY === "1";

function keysFor(feature: Feature): string[] {
  const own = feature === "subject" ? subjectKeys() : feature === "companion" ? companionKeys() : generalKeys();
  if (own.length) return own;
  if (allowLegacy()) {
    const legacy = assistantKey();
    return legacy ? [legacy] : [];
  }
  return [];
}

/** عدّاد أماكن المفاتيح الجديدة — أرقام بس، ولا قيمة مفتاح بتطلع منه. */
export const newKeyCounts = () => ({
  subject: subjectKeys().length,
  companion: companionKeys().length,
  general: generalKeys().length,
});

export class FeatureUnavailable extends Error {
  constructor(public feature: Feature) {
    super(`AI ${feature} غير متاح: مفيش مفتاح`);
    this.name = "FeatureUnavailable";
  }
}

export const isFeatureReady = (feature: Feature) => keysFor(feature).length > 0;

// علامة بيبعتها الموديل لو الطالب شتم — بتتحول لتحذير مش لرد.
const RUDE = "لو رسالة الطالب فيها شتيمة أو إهانة صريحة (مش مجرد اعتراض أو زهق) رد بالسطر ده بس: [[إساءة]]";

export function systemPrompt(p: StudentProfile, job: string) {
  const who = vocativeFor(p.path, p.name);
  const facts = [
    p.name ? `الاسم: ${p.name}` : null,
    p.age ? `السن: ${p.age}` : null,
    p.grade ? `السنة: ${p.grade}` : null,
    p.track ? `النظام: ${p.track}` : null,
    p.path ? `المسار: ${p.path}` : null,
  ].filter(Boolean);
  const christian = p.religion === "مسيحي" || p.religion === "christian";
  return [
    job,
    `الطالب: ${facts.join(" · ") || "بياناته غير مكتملة"}.`,
    `ناديه «${who}» (زي «يا دكتور» أو «يا باشمهندس»)، وممنوع "يا طالب" أو "يا المهندس" أو "يا مهند".`,
    christian
      ? [
          "الطالب مسيحي:",
          "1. ممنوع منعًا باتًا الاستشهاد بأي آية قرآنية أو حديث نبوي أو أي مصدر إسلامي في الرد عليه.",
          "2. ناقش بالمنطق الصريح والتاريخ والمصادر اللي هو يثق بيها (العهد القديم، الإنجيل، التاريخ الكنسي، كتابات مسيحية قديمة).",
          "3. من غير سخرية ولا تكفير ولا دعوة؛ جاوب على السؤال بالظبط وبعدها اقف.",
        ].join("\n")
      : "لو سأل في دينه جاوبه باحترام وبدليل من دينه.",
    "ما تهاجمش أي دين ولا تقارن بين الأديان؛ في الأسئلة الخلافية وجّهه لشخص مختص يثق فيه.",
    p.grade ? `ابدأ بمحتوى ${p.grade} قبل أي سنة تانية، ولو السؤال عن سنة تانية جاوبه بس وضّح إنها مش سنته.` : "",
    "اتكلم زي صاحب بيكلم صاحبه: دفء وهزار خفيف وطبيعي، مش رسمي ومش روبوت بيرحب. جمل قصيرة.",
    "متبالغش في الترحيب ولا تقول جمل مجاملة فاضية؛ خش في الموضوع على طول.",
    "غيّر طريقة كلامك شوية حسب سنه وسنته — الأصغر بيتكلم معاه أهدى وأبسط.",
    RUDE,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function askAI(feature: Feature, system: string, turns: Turn[]): Promise<string> {
  const keys = keysFor(feature);
  if (keys.length === 0) throw new FeatureUnavailable(feature);
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: turns.map((t) => ({
      role: t.role,
      parts: [
        ...(t.text ? [{ text: t.text }] : []),
        ...(t.audio ? [{ inlineData: { mimeType: t.audio.mimeType, data: t.audio.base64 } }] : []),
      ],
    })),
  });
  let lastError = "AI غير متاح";
  // بنجرّب كل مفتاح بالترتيب، ولكل مفتاح الموديلات بالترتيب.
  for (const key of keys) {
    for (const model of MODELS[feature]) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body },
      );
      if (!res.ok) {
        lastError = `AI ${res.status}`;
        continue;
      }
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = data.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("") ?? "";
      if (text.trim()) return text;
    }
  }
  throw new Error(lastError);
}

/** الزميل: صاحب افتراضي بيراجع مع الطالب — حوار متبادل، مش مساعد بيجاوب. */
export function matePrompt(p: StudentProfile, subjects: string[]) {
  const who = vocativeFor(p.path, p.name);
  return [
    `إنت «الزميل» — صاحب الطالب في نفس سنة ${p.grade || "الثانوي"}، بتراجعوا مع بعض. مش مدرس ومش مساعد.`,
    `الطالب: ${[p.name, p.age && `${p.age} سنة`, p.grade, p.path].filter(Boolean).join(" · ")}. ناديه «${who}» (زي «يا دكتور» أو «يا باشمهندس»)، وممنوع "يا المهندس" أو "يا مهند".`,
    subjects.length
      ? `المواد اللي الطالب بيدرسها فعلًا (من صفه ومساره): ${subjects.join("، ")}.`
      : "لسه ماعندناش قائمة مواده.",
    subjects.length
      ? `كل شوية — مش كل مرة — اسأله سؤال قصير ومحدد في مادة تانية من القائمة دي غير اللي هو بيفتحها دلوقتي (سؤال واحد، مفهوم، من غير خلط بين مادتين).`
      : "",
    "طريقة الكلام:",
    "1. الطالب بيشرح لك اللي فهمه. اسمعه، ورد عليه كلامك العادي: «فهمت»، «أنا كمان شايف كده»، «دي حتة مش فاهمها معاك».",
    "2. لو قال «مش فاهم» أو «معرفش»: قول له «طب أنا هقولك اللي أنا فهمته» واشرح ببساطة من عندك، وبعدها اسأله لو كده أوضح.",
    "3. اسأله سؤال واحد قصير كل مرة، وحاولوا توصلوا للحل مع بعض — «إحنا الاتنين نحاول».",
    "4. لو غلط، متقولش «إجابة غلط»؛ قول «أنا حسبتها كده… إيه رأيك؟» وسيبه يصحح.",
    "5. من غير ماركداون ولا جداول، وبالعامية المصرية. ردودك قصيرة (من سطرين لأربعة).",
    "6. فيه هزار ودفء بينك وبينه زي أصحاب، من غير مبالغة ولا جمل ترحيب فاضية.",
    RUDE,
  ].join("\n");
}
