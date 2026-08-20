-- 1) Remove plaintext password storage
DROP TABLE IF EXISTS public.password_vault;

-- 2) Lock down SECURITY DEFINER helpers callable by app users
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;

-- 3) Avatars bucket: owner or admin reads only
DROP POLICY IF EXISTS "avatars read" ON storage.objects;
CREATE POLICY "avatars owner read" ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'avatars'
  AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
);

-- 4) banned_words readable by admins only; enforcement moves into the DB
DROP POLICY IF EXISTS "words read" ON public.banned_words;
CREATE POLICY "words admin read" ON public.banned_words FOR SELECT TO authenticated
USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.enforce_banned_words()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.banned_words w
    WHERE w.word <> '' AND lower(NEW.text) LIKE '%' || lower(w.word) || '%'
  ) THEN
    RAISE EXCEPTION 'BANNED_WORD';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_banned_words() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS chat_messages_banned_words ON public.chat_messages;
CREATE TRIGGER chat_messages_banned_words
BEFORE INSERT ON public.chat_messages
FOR EACH ROW EXECUTE FUNCTION public.enforce_banned_words();

-- 5) Chat readable only by non-suspended members
DROP POLICY IF EXISTS "chat read" ON public.chat_messages;
CREATE POLICY "chat read" ON public.chat_messages FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.banned = false
  )
);

-- 6) Validate & throttle public password reset requests
CREATE OR REPLACE FUNCTION public.validate_password_reset_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.name := btrim(NEW.name);
  NEW.phone := btrim(NEW.phone);
  NEW.status := 'open';

  IF length(NEW.name) < 3 OR length(NEW.name) > 80 THEN
    RAISE EXCEPTION 'INVALID_NAME';
  END IF;

  IF NEW.phone !~ '^0[0-9]{10}$' THEN
    RAISE EXCEPTION 'INVALID_PHONE';
  END IF;

  IF NEW.note IS NOT NULL AND length(NEW.note) > 300 THEN
    RAISE EXCEPTION 'INVALID_NOTE';
  END IF;

  IF (
    SELECT count(*) FROM public.password_reset_requests r
    WHERE r.phone = NEW.phone AND r.created_at > now() - interval '1 hour'
  ) >= 3 THEN
    RAISE EXCEPTION 'TOO_MANY_REQUESTS';
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_password_reset_request() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS validate_password_reset_request_trg ON public.password_reset_requests;
CREATE TRIGGER validate_password_reset_request_trg
BEFORE INSERT ON public.password_reset_requests
FOR EACH ROW EXECUTE FUNCTION public.validate_password_reset_request();