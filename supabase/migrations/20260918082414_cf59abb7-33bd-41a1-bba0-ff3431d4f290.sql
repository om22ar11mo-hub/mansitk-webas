CREATE TABLE public.private_notes (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.private_notes TO authenticated;
GRANT ALL ON public.private_notes TO service_role;

ALTER TABLE public.private_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own notes select" ON public.private_notes FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own notes insert" ON public.private_notes FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own notes update" ON public.private_notes FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own notes delete" ON public.private_notes FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX private_notes_user_idx ON public.private_notes(user_id, created_at DESC);

CREATE TRIGGER update_private_notes_updated_at
BEFORE UPDATE ON public.private_notes
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();