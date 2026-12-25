-- تصحيح امتحانات الوزارة: بنحفظ نتيجة التصحيح (نصوص وأرقام بس — مفيش صور مخزّنة)
-- وكل خطأ ليه نوع ومهارة، والتدريبات بتبني على نفس النوع لحد ما يتقفل.
CREATE TABLE IF NOT EXISTS public.exam_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  subject text,
  grade text,
  total_score numeric,
  max_score numeric,
  pct numeric,
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  summary text
);

CREATE TABLE IF NOT EXISTS public.exam_drills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  correction_id uuid REFERENCES public.exam_corrections(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  skill text NOT NULL,
  error_type text,
  question jsonb NOT NULL,
  answered boolean NOT NULL DEFAULT false,
  correct boolean,
  answered_at timestamptz
);

CREATE INDEX IF NOT EXISTS exam_corrections_user_idx
  ON public.exam_corrections (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS exam_drills_user_skill_idx
  ON public.exam_drills (user_id, skill, answered);

GRANT SELECT, INSERT, DELETE ON public.exam_corrections TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_drills TO authenticated;
GRANT ALL ON public.exam_corrections TO service_role;
GRANT ALL ON public.exam_drills TO service_role;

ALTER TABLE public.exam_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_drills ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "own corrections read" ON public.exam_corrections;
CREATE POLICY "own corrections read" ON public.exam_corrections
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());
DROP POLICY IF EXISTS "own corrections insert" ON public.exam_corrections;
CREATE POLICY "own corrections insert" ON public.exam_corrections
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own corrections delete" ON public.exam_corrections;
CREATE POLICY "own corrections delete" ON public.exam_corrections
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own drills read" ON public.exam_drills;
CREATE POLICY "own drills read" ON public.exam_drills
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());
DROP POLICY IF EXISTS "own drills insert" ON public.exam_drills;
CREATE POLICY "own drills insert" ON public.exam_drills
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own drills update" ON public.exam_drills;
CREATE POLICY "own drills update" ON public.exam_drills
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own drills delete" ON public.exam_drills;
CREATE POLICY "own drills delete" ON public.exam_drills
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
