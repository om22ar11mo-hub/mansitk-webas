-- تراجع عن migration 20261226120000_reset_security_hardening.sql
begin;

-- ١) رجّع سياسة الإدخال القديمة والصلاحيات
create policy "anyone can request reset" on public.password_reset_requests
  for insert to anon, authenticated with check (true);
grant insert on public.password_reset_requests to anon;
grant insert on public.password_reset_requests to authenticated;

-- رجّع الـtrigger لنسخته القديمة (من غير فرض الإيميل)
create or replace function public.validate_password_reset_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  NEW.name := btrim(NEW.name);
  NEW.phone := btrim(NEW.phone);
  NEW.status := 'open';
  if length(NEW.name) < 3 or length(NEW.name) > 80 then raise exception 'INVALID_NAME'; end if;
  if NEW.phone !~ '^0[0-9]{10}$' then raise exception 'INVALID_PHONE'; end if;
  if NEW.note is not null and length(NEW.note) > 300 then raise exception 'INVALID_NOTE'; end if;
  if (select count(*) from public.password_reset_requests r where r.phone = NEW.phone and r.created_at > now() - interval '1 hour') >= 3 then
    raise exception 'TOO_MANY_REQUESTS';
  end if;
  return NEW;
end;
$$;

-- ٢) شيل حماية رقم الموبايل
drop trigger if exists guard_profile_phone_trg on public.profiles;
drop function if exists public.guard_profile_phone();

-- ٣) شيل الـrate limit
drop function if exists public.rate_limit_hit(text, integer, integer);
drop table if exists public.api_rate_limits;

commit;
