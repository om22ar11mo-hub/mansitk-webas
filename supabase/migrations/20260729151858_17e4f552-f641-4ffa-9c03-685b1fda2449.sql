CREATE TABLE public.password_vault (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text,
  password text NOT NULL,
  source text NOT NULL DEFAULT 'signup',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.password_vault TO service_role;
ALTER TABLE public.password_vault ENABLE ROW LEVEL SECURITY;
-- no policies: only reachable through the service role on the server

CREATE TABLE public.banned_words (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  word text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.banned_words TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.banned_words TO authenticated;
GRANT ALL ON public.banned_words TO service_role;
ALTER TABLE public.banned_words ENABLE ROW LEVEL SECURITY;
CREATE POLICY "words read" ON public.banned_words FOR SELECT TO authenticated USING (true);
CREATE POLICY "words admin write" ON public.banned_words FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

INSERT INTO public.banned_words (word) VALUES ('كلب'),('حمار'),('غبي'),('خرا'),('لعنة'),('يلعن') ON CONFLICT DO NOTHING;