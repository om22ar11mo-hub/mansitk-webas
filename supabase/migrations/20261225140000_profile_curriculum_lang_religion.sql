-- ملف الطالب: لغة المنهج (عربي / إنجليزي / فرنسي) والديانة (لمحتوى مادة الدين بس).
-- الاتنين اختياريين على مستوى الداتابيز (حسابات قديمة ملهاش قيمة)، وشاشة البيانات
-- بتطلبهم مرة واحدة. religion مش بتتقرأ في أي مكان عام — بتتستخدم بس لاختيار محتوى
-- مادة الدين (إسلامية / مسيحية) في المساعد والمحتوى.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS curriculum_lang text,
  ADD COLUMN IF NOT EXISTS religion text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_curriculum_lang_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_curriculum_lang_check
      CHECK (curriculum_lang IS NULL OR curriculum_lang IN ('عربي', 'إنجليزي', 'فرنسي'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_religion_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_religion_check
      CHECK (religion IS NULL OR religion IN ('مسلم', 'مسيحي'));
  END IF;
END
$$;

-- نفس نمط الصلاحيات الموجود: الأعمدة المسموح للطالب يحدّثها بنفسه
GRANT UPDATE (curriculum_lang, religion) ON public.profiles TO authenticated;
