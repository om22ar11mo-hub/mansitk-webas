CREATE TABLE public.admin_ai_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  question text NOT NULL,
  reply text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','error')),
  error_text text,
  actions text,
  created_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz
);
CREATE INDEX admin_ai_messages_user_created_idx ON public.admin_ai_messages (user_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE ON public.admin_ai_messages TO authenticated;
GRANT ALL ON public.admin_ai_messages TO service_role;
ALTER TABLE public.admin_ai_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin ai select own" ON public.admin_ai_messages FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin ai insert own" ON public.admin_ai_messages FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin ai update own" ON public.admin_ai_messages FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (user_id = auth.uid() AND public.has_role(auth.uid(), 'admin'));