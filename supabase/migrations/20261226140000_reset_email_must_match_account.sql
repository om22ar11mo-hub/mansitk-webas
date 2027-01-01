-- الـtrigger يرفض أي إيميل في طلب الاسترجاع مش مطابق لإيميل الحساب صاحب الرقم
create or replace function public.validate_password_reset_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  account_email text;
  derived_email text;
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

  derived_email := 's' || regexp_replace(NEW.phone, '\D', '', 'g') || '@ibda2.app';

  select u.email into account_email
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.phone = NEW.phone
  order by p.created_at
  limit 1;

  account_email := coalesce(account_email, derived_email);

  if NEW.email is not null and lower(btrim(NEW.email)) <> lower(account_email) then
    raise exception 'EMAIL_MISMATCH';
  end if;

  NEW.email := account_email;

  return NEW;
end;
$$;
revoke all on function public.validate_password_reset_request() from public, anon, authenticated;
