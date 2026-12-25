-- بنحفظ نقاط الضعف نفسها مع التصحيح عشان صفحة «نقاط ضعفي» تجمعها عبر الامتحانات
ALTER TABLE public.exam_corrections
  ADD COLUMN IF NOT EXISTS weak_points jsonb NOT NULL DEFAULT '[]'::jsonb;
