-- أتمتة طلبات استرجاع كلمة السر: أعمدة إضافية بس (additive)، مفيش أي تغيير على موجود.
alter table public.password_reset_requests
  add column if not exists user_id uuid,
  add column if not exists email text,
  add column if not exists recovery_link text,
  add column if not exists link_created_at timestamptz,
  add column if not exists request_token uuid not null default gen_random_uuid(),
  add column if not exists attempts integer not null default 0,
  add column if not exists last_error text;

-- الحالات: نطابق القديم الأول، وبعدين نحط القيد
update public.password_reset_requests set status = 'pending' where status = 'open';
update public.password_reset_requests set status = 'sent' where status = 'done';
update public.password_reset_requests set status = 'pending'
  where status not in ('open', 'pending', 'link_ready', 'sent', 'failed', 'no_account');

alter table public.password_reset_requests drop constraint if exists password_reset_requests_status_chk;
alter table public.password_reset_requests
  add constraint password_reset_requests_status_chk
  check (status in ('open', 'pending', 'link_ready', 'sent', 'failed', 'no_account'));

create index if not exists password_reset_requests_status_idx
  on public.password_reset_requests (status, created_at desc);

-- اللينك ميقريش غير بمفتاح الخدمة: نشيل صلاحية القراءة الكاملة عن الطلبة
-- ونديهم الأعمدة المسموحة بس (من غير recovery_link ولا request_token).
revoke select on public.password_reset_requests from authenticated;
grant select (id, name, phone, note, status, created_at, updated_at, email, user_id,
              link_created_at, attempts, last_error)
  on public.password_reset_requests to authenticated;
