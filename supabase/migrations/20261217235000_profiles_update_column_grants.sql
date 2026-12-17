-- Security fix: a signed-in user must not be able to un-suspend their own account.
-- Only admins change `banned`, through the set_student_banned security-definer RPC.
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (name, phone, grade, avatar_url, track, study_path, elective, governorate, city, active_session) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.set_student_banned(_target uuid, _banned boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  UPDATE public.profiles SET banned = _banned WHERE id = _target;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_student_banned(uuid, boolean) TO authenticated;

notify pgrst, 'reload schema';
