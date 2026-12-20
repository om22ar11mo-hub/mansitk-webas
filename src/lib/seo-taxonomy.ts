// تصنيف المواد والصفوف لصفحات البحث: بنحوّل أسماء المواد المتفرّقة في قاعدة
// البيانات (عربي / اللغة العربية / عربي-نحو …) لمادة واحدة بسلاج ثابت، عشان
// مايبقاش عندنا عشر صفحات شبه بعض لجوجل.

export type SubjectDef = {
  key: string;
  slug: string;
  name: string; // الاسم اللي بيتكتب في العنوان
  keywords: string[]; // كلمات بتدخل في الوصف بشكل طبيعي
};

export type GradeDef = {
  slug: string;
  name: string; // الاسم الكامل
  short: string; // اللي بيتكتب في العنوان
  keywords: string[];
};

const S = (key: string, slug: string, name: string, keywords: string[]): SubjectDef => ({
  key,
  slug,
  name,
  keywords,
});

export const SUBJECTS: SubjectDef[] = [
  S("arabic", "arabic", "اللغة العربية", ["نحو", "بلاغة", "أدب", "قصة", "تدريبات"]),
  S("english", "english", "اللغة الإنجليزية", ["قواعد", "vocabulary", "قصة", "تدريبات"]),
  S("french", "french", "اللغة الفرنسية", ["قواعد", "قصة", "تدريبات"]),
  S("german", "german", "اللغة الألمانية", ["قواعد", "تدريبات"]),
  S("italian", "italian", "اللغة الإيطالية", ["قواعد", "تدريبات"]),
  S("spanish", "spanish", "اللغة الإسبانية", ["قواعد", "تدريبات"]),
  S("chinese", "chinese", "اللغة الصينية", ["تدريبات"]),
  S("math", "math", "الرياضيات", ["جبر", "تفاضل", "إحصاء", "مسائل محلولة"]),
  S("physics", "physics", "الفيزياء", ["مسائل", "قوانين", "تدريبات"]),
  S("chemistry", "chemistry", "الكيمياء", ["معادلات", "تدريبات"]),
  S("biology", "biology", "الأحياء", ["رسومات", "تدريبات"]),
  S("science", "integrated-science", "العلوم المتكاملة", ["تدريبات"]),
  S("history", "history", "التاريخ", ["مذكرات", "مراجعات"]),
  S("geography", "geography", "الجغرافيا", ["خرائط", "مراجعات"]),
  S("it", "information-technology", "تكنولوجيا المعلومات", ["حاسب", "تدريبات"]),
  S("programming", "programming-ai", "البرمجة والذكاء الاصطناعي", ["كود", "تدريبات"]),
  S("finance", "financial-culture", "الثقافة المالية", ["مذكرات", "مراجعات"]),
  S("accounting", "accounting", "المحاسبة", ["قيود", "تدريبات"]),
  S("business", "business", "إدارة الأعمال", ["مذكرات", "مراجعات"]),
  S("psychology", "psychology", "علم النفس والاجتماع", ["مذكرات", "مراجعات"]),
  S("philosophy", "philosophy", "الفلسفة والمنطق", ["مذكرات", "مراجعات"]),
  S("islamic", "islamic-education", "التربية الدينية الإسلامية", ["فقه", "تفسير", "حديث", "توحيد"]),
  S("christian", "christian-education", "التربية الدينية المسيحية", ["مذكرات"]),
  S("civics", "civics", "المواطنة وحقوق الإنسان", ["مذكرات"]),
];

export const GRADES: GradeDef[] = [
  {
    slug: "first-secondary",
    name: "الصف الأول الثانوي",
    short: "أولى ثانوي",
    keywords: ["أولى ثانوي", "الصف الأول الثانوي"],
  },
  {
    slug: "second-secondary",
    name: "الصف الثاني الثانوي",
    short: "تانية بكالوريا",
    keywords: ["تانية بكالوريا", "الصف الثاني الثانوي", "بكالوريا"],
  },
  {
    slug: "third-secondary",
    name: "الصف الثالث الثانوي",
    short: "ثالثة ثانوي",
    keywords: ["ثالثة ثانوي", "الصف الثالث الثانوي", "ثانوية عامة"],
  },
];

/** أسماء المواد زي ما هي مكتوبة في قاعدة البيانات → مفتاح المادة */
const RAW_SUBJECTS: Record<string, string> = {
  // عربي
  "عربي": "arabic",
  "اللغة العربية": "arabic",
  "عربي (قصة)": "arabic",
  "عربي-ادب": "arabic",
  "عربي-نحو": "arabic",
  "عربي-صرف": "arabic",
  "عربي-عروض": "arabic",
  "نحو": "arabic",
  "صرف": "arabic",
  "نحو وصرف": "arabic",
  "بلاغة": "arabic",
  "ادب ونصوص": "arabic",
  "مطالعة وإنشاء": "arabic",
  "تاريخ الأدب": "arabic",
  "شرح بن عقيل علي ألفية بن مالك (النحو)": "arabic",
  // إنجليزي
  "انجليزي": "english",
  "إنجليزي": "english",
  "إنجليزي (قصة)": "english",
  "إنجليزي لغة تانية": "english",
  "اللغة الإنجليزية-لغة أجنبية أولى": "english",
  "اللغة الإنجليزية-لغة أجنبية ثانية": "english",
  "اللغة الإنجليزية - مستوى رفيع": "english",
  // فرنساوي
  "فرنساوي": "french",
  "فرنساوي لغة أولى": "french",
  "فرنساوي لغة تانية": "french",
  "فرنساوي (قصة)": "french",
  "فرنساوي (كراسة تدريبات)": "french",
  "اللغة الفرنسية-لغة أجنبية أولى": "french",
  "اللغة الفرنسية-لغة أجنبية ثانية": "french",
  "اللغة الفرنسية - مستوى رفيع": "french",
  // ألماني
  "ألماني": "german",
  "اللغة الألمانية-لغة أجنبية أولى": "german",
  "اللغة الألمانية-لغة أجنبية ثانية": "german",
  // إيطالي
  "إيطالي": "italian",
  "اللغة الإيطالية-لغة أجنبية ثانية": "italian",
  // إسباني
  "إسباني": "spanish",
  "اللغة الإسبانية-لغة أجنبية ثانية": "spanish",
  // صيني
  "صيني": "chinese",
  "اللغة الصينية-لغة أجنبية ثانية": "chinese",
  // رياضيات
  "رياضيات": "math",
  "الرياضيات": "math",
  "رياضيات-جبر": "math",
  "رياضيات-تفاضل": "math",
  "رياضيات-تطبيقات": "math",
  "رياضيات بحتة": "math",
  "رياضيات تطبيقية": "math",
  "رياضيات عامة": "math",
  "إحصاء": "math",
  "الرياضيات باللغة العربية": "math",
  "الرياضيات باللغة الإنجليزية": "math",
  "الرياضيات البحتة باللغة العربية": "math",
  "الرياضيات البحتة باللغة الإنجليزية": "math",
  "الرياضيات العامة باللغة العربية": "math",
  "الرياضيات العامة باللغة الإنجليزية": "math",
  "تطبيقات الرياضيات باللغة العربية": "math",
  "تطبيقات الرياضيات باللغة الإنجليزية": "math",
  "رياضيات (إنجليزي)": "math",
  "رياضيات (فرنساوي)": "math",
  "رياضيات بحتة (إنجليزي)": "math",
  "رياضيات بحتة (فرنساوي)": "math",
  "رياضيات تطبيقية (إنجليزي)": "math",
  "رياضيات تطبيقية (فرنساوي)": "math",
  "رياضيات عامة (إنجليزي)": "math",
  "إحصاء (إنجليزي)": "math",
  "إحصاء (فرنساوي)": "math",
  // فيزياء
  "فيزياء": "physics",
  "الفيزياء": "physics",
  "فيزياء (إنجليزي)": "physics",
  "فيزياء (فرنساوي)": "physics",
  "الفيزياء باللغة العربية": "physics",
  "الفيزياء باللغة الإنجليزية": "physics",
  // كيمياء
  "كيمياء": "chemistry",
  "الكيمياء": "chemistry",
  "كيمياء (إنجليزي)": "chemistry",
  "كيمياء (فرنساوي)": "chemistry",
  "الكيمياء باللغة العربية": "chemistry",
  "الكيمياء باللغة الإنجليزية": "chemistry",
  // أحياء
  "أحياء": "biology",
  "احياء": "biology",
  "أحياء (إنجليزي)": "biology",
  "أحياء (فرنساوي)": "biology",
  // علوم متكاملة
  "علوم متكاملة": "science",
  "علوم متكاملة (إنجليزي)": "science",
  "علوم متكاملة (فرنساوي)": "science",
  "العلوم المتكاملة باللغة العربية": "science",
  "العلوم المتكاملة باللغة الإنجليزية": "science",
  // تاريخ
  "تاريخ": "history",
  "التاريخ": "history",
  "تاريخ مصري": "history",
  // جغرافيا
  "جغرافيا": "geography",
  "الجغرافيا": "geography",
  "جغرافيا التنمية": "geography",
  // تكنولوجيا معلومات
  "تكنولوجيا معلومات": "it",
  "تكنولوجيا معلومات (إنجليزي)": "it",
  // برمجة
  "برمجة وذكاء اصطناعي": "programming",
  "برمجة وذكاء اصطناعي (إنجليزي)": "programming",
  "البرمجة والذكاء الإصطناعي باللغة العربية": "programming",
  "البرمجة والذكاء الاصطناعي باللغة الإنجليزية": "programming",
  // ثقافة مالية
  "ثقافة مالية": "finance",
  "ثقافة مالية (إنجليزي)": "finance",
  "الثقافة المالية باللغة العربية": "finance",
  "الثقافة المالية باللغة الإنجليزية": "finance",
  // محاسبة
  "محاسبة": "accounting",
  "Accuonting-En": "accounting",
  // إدارة أعمال
  "إدارة أعمال": "business",
  "إدارة أعمال (إنجليزي)": "business",
  // علم نفس
  "علم نفس": "psychology",
  "علم نفس واجتماع": "psychology",
  "علم النفس والاجتماع": "psychology",
  // فلسفة
  "فلسفة ومنطق": "philosophy",
  "الفلسفة والمنطق": "philosophy",
  "منطق": "philosophy",
  // دين إسلامي
  "تربية دينية إسلامية": "islamic",
  "التربية الدينية الإسلامية": "islamic",
  "فقه": "islamic",
  "تفسير": "islamic",
  "حديث": "islamic",
  "توحيد": "islamic",
  "المختار من الإقناع فى حل ألفاظ أبي شجاع": "islamic",
  // دين مسيحي
  "تربية دينية مسيحية": "christian",
  "التربية الدينية المسيحية": "christian",
  // مواطنة
  "مواطنة وحقوق إنسان": "civics",
  "المواطنة وحقوق الإنسان": "civics",
  "تربية وطنية": "civics",
};

/** مادة زي ما هي في الداتابيز → تعريفها، أو null لو مش مادة معروفة (زي «امتحانات») */
export function subjectOf(raw: string | null | undefined): SubjectDef | null {
  if (!raw) return null;
  const key = RAW_SUBJECTS[raw.trim()];
  if (!key) return null;
  return SUBJECTS.find((s) => s.key === key) ?? null;
}

export function gradeOf(raw: string | null | undefined): GradeDef | null {
  if (!raw) return null;
  const name = raw.trim();
  return GRADES.find((g) => g.name === name) ?? null;
}

export type MinimalBook = {
  slug: string;
  title: string;
  subject?: string | null;
  grade?: string | null;
  material_type?: string | null;
};

/** يجيب كتب مادة وصف معيّنين بالسلاج */
export function booksFor<T extends MinimalBook>(books: T[], subjectSlug: string, gradeSlug: string): T[] {
  const subject = SUBJECTS.find((s) => s.slug === subjectSlug);
  const grade = GRADES.find((g) => g.slug === gradeSlug);
  if (!subject || !grade) return [];
  return books.filter((b) => subjectOf(b.subject)?.key === subject.key && gradeOf(b.grade)?.slug === grade.slug);
}

/** كل تركيبة مادة×صف فيها كتب فعلية — دي بس اللي بنعملها صفحات */
export function landingPairs(books: MinimalBook[]): { subject: SubjectDef; grade: GradeDef; count: number }[] {
  const counts = new Map<string, number>();
  for (const b of books) {
    const s = subjectOf(b.subject);
    const g = gradeOf(b.grade);
    if (!s || !g) continue;
    const k = `${s.key}|${g.slug}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const out: { subject: SubjectDef; grade: GradeDef; count: number }[] = [];
  for (const s of SUBJECTS) {
    for (const g of GRADES) {
      const count = counts.get(`${s.key}|${g.slug}`) ?? 0;
      if (count > 0) out.push({ subject: s, grade: g, count });
    }
  }
  return out;
}
