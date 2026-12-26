-- شرط «الرقم = إيميل الحساب» ينطبق بس على الحسابات اللي إيميلها وهمي (s<رقم>@ibda2.app).
-- الحسابات اللي إيميلها حقيقي (زي الأدمن) مسموح لها برقم، والمهم إنه ميتكررش وميتغيّرش من صاحب الحساب.
create or replace function public.guard_profile_phone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  digits text;
  auth_email text;
begin
  digits := regexp_replace(coalesce(NEW.phone, ''), '\D', '', 'g');

  if digits <> '' and exists (
    select 1 from public.profiles p where p.phone = NEW.phone and p.id <> NEW.id
  ) then
    raise exception 'PHONE_TAKEN';
  end if;

  if TG_OP = 'INSERT' then
    select u.email into auth_email from auth.users u where u.id = NEW.id;
    if digits <> '' and auth_email is not null
       and auth_email like 's%@ibda2.app'
       and split_part(auth_email, '@', 1) <> 's' || digits then
      raise exception 'PHONE_MISMATCH';
    end if;
    return NEW;
  end if;

  if NEW.phone is distinct from OLD.phone then
    if session_user in ('postgres', 'supabase_admin')
       or current_setting('role', true) in ('service_role', 'postgres')
       or public.is_admin() then
      return NEW;
    end if;
    raise exception 'PHONE_IMMUTABLE';
  end if;

  return NEW;
end;
$$;
revoke all on function public.guard_profile_phone() from public, anon, authenticated;
