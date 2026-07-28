CREATE TABLE public.password_reset_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  note text,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

GRANT INSERT ON public.password_reset_requests TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.password_reset_requests TO authenticated;
GRANT ALL ON public.password_reset_requests TO service_role;

ALTER TABLE public.password_reset_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can request reset" ON public.password_reset_requests
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "admins read resets" ON public.password_reset_requests
  FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "admins update resets" ON public.password_reset_requests
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "admins delete resets" ON public.password_reset_requests
  FOR DELETE TO authenticated USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TRIGGER update_password_reset_requests_updated_at
  BEFORE UPDATE ON public.password_reset_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY "avatars admin insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND public.is_admin());
CREATE POLICY "avatars admin update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND public.is_admin());
CREATE POLICY "avatars admin delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND public.is_admin());

CREATE POLICY "admins delete profiles" ON public.profiles
  FOR DELETE TO authenticated USING (public.is_admin());