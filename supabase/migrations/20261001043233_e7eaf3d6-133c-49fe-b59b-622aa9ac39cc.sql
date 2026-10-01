CREATE OR REPLACE FUNCTION public.protect_super_admin()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.role = 'admin' AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.user_id AND lower(u.email) = 'om22ar11mo@gmail.com') THEN
    RAISE EXCEPTION 'SUPER_ADMIN_PROTECTED';
  END IF;
  RETURN OLD;
END; $$;
DROP TRIGGER IF EXISTS protect_super_admin_role ON public.user_roles;
CREATE TRIGGER protect_super_admin_role BEFORE DELETE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.protect_super_admin();
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin' FROM auth.users WHERE lower(email) = 'om22ar11mo@gmail.com'
ON CONFLICT (user_id, role) DO NOTHING;