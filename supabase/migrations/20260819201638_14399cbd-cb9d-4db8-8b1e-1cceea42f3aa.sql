ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS track text,
  ADD COLUMN IF NOT EXISTS study_path text,
  ADD COLUMN IF NOT EXISTS elective text;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, name, phone, grade, track, study_path, elective)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name',''),
    NEW.raw_user_meta_data->>'phone',
    NEW.raw_user_meta_data->>'grade',
    NEW.raw_user_meta_data->>'track',
    NEW.raw_user_meta_data->>'study_path',
    NEW.raw_user_meta_data->>'elective'
  ) ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'student') ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$function$;