CREATE POLICY "roles admin insert" ON public.user_roles
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "roles admin delete" ON public.user_roles
  FOR DELETE TO authenticated USING (public.is_admin());
GRANT INSERT, DELETE ON public.user_roles TO authenticated;