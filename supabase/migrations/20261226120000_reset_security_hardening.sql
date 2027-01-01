-- تقوية أمان استرجاع كلمة السر + رقم الموبايل
-- الثغرة ١: أي زائر كان يقدر يضيف صف في password_reset_requests بإيميل من عنده،
--           والـcron بيولّد اللينك للإيميل ده ويتبعت على رقم الصف => استيلاء على أي حساب.
-- الثغرة ٢: الطالب كان يقدر يغيّر profiles.phone لرقم حساب تاني، و/api/reset-send بيدوّر بالرقم.

-- ============ ١) طلبات الاسترجاع: السيرفر بس ============
drop policy if exists "anyone can request reset" on public.password_reset_requests;
revoke insert, update, delete on public.password_reset_requests from anon;
revoke insert on public.password_reset_requests from authenticated;

create or replace function public.validate_password_reset_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  NEW.name := btrim(coalesce(NEW.name, ''));
  NEW.phone := btrim(coalesce(NEW.phone, ''));
  NEW.status := 'open';

  if length(NEW.name) < 3 or length(NEW.name) > 80 then
    raise exception 'INVALID_NAME';
  end if;

  if NEW.phone !~ '^0[0-9]{10}$' then
    raise exception 'INVALID_PHONE';
  end if;

  if NEW.note is not null and length(NEW.note) > 300 then
    raise exception 'INVALID_NOTE';
  end if;

  if (
    select count(*) from public.password_reset_requests r
    where r.phone = NEW.phone and r.created_at > now() - interval '1 hour'
  ) >= 3 then
    raise exception 'TOO_MANY_REQUESTS';
  end if;

  -- الحساب اللي هيتولّد له لينك = صاحب الرقم، مش أي إيميل يكتبه العميل
  NEW.email := 's' || regexp_replace(NEW.phone, '\D', '', 'g') || '@ibda2.app';

  return NEW;
end;
$$;
revoke all on function public.validate_password_reset_request() from public, anon, authenticated;

-- ============ ٢) رقم الموبايل: ثابت ومتطابق مع حساب الدخول ============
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
    if digits <> '' and auth_email is not null and split_part(auth_email, '@', 1) <> 's' || digits then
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

drop trigger if exists guard_profile_phone_trg on public.profiles;
create trigger guard_profile_phone_trg
before insert or update on public.profiles
for each row execute function public.guard_profile_phone();

-- ============ ٣) Rate limit على check-phone و reset-send ============
create table if not exists public.api_rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0
);
alter table public.api_rate_limits enable row level security;
revoke all on public.api_rate_limits from anon, authenticated;

create or replace function public.rate_limit_hit(_key text, _limit integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
begin
  insert into public.api_rate_limits (key, window_start, hits)
  values (_key, now(), 1)
  on conflict (key) do update set
    hits = case
      when public.api_rate_limits.window_start < now() - make_interval(secs => _window_seconds) then 1
      else public.api_rate_limits.hits + 1
    end,
    window_start = case
      when public.api_rate_limits.window_start < now() - make_interval(secs => _window_seconds) then now()
      else public.api_rate_limits.window_start
    end
  returning hits into v_hits;

  return v_hits <= _limit;
end;
$$;
revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;
