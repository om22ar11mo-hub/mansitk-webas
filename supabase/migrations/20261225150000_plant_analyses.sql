-- ملفات تحليل النبات: بنحفظ نص التحليل بس (مفيش صور مخزّنة خالص).
-- كل طالب بيشوف ملفاته هو بس.
CREATE TABLE IF NOT EXISTS public.plant_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  species text,
  healthy boolean,
  not_plant boolean NOT NULL DEFAULT false,
  summary text,
  payload jsonb
);

CREATE INDEX IF NOT EXISTS plant_analyses_user_created_idx
  ON public.plant_analyses (user_id, created_at DESC);

GRANT SELECT, INSERT, DELETE ON public.plant_analyses TO authenticated;
GRANT ALL ON public.plant_analyses TO service_role;

ALTER TABLE public.plant_analyses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "own plant analyses read" ON public.plant_analyses;
CREATE POLICY "own plant analyses read" ON public.plant_analyses
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "own plant analyses insert" ON public.plant_analyses;
CREATE POLICY "own plant analyses insert" ON public.plant_analyses
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "own plant analyses delete" ON public.plant_analyses;
CREATE POLICY "own plant analyses delete" ON public.plant_analyses
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
