-- قفل طلبات استرجاع كلمة السر القديمة (أقدم من 7 أيام) + السماح بحالة expired
alter table public.password_reset_requests drop constraint if exists password_reset_requests_status_chk;

alter table public.password_reset_requests
  add constraint password_reset_requests_status_chk
  check (status in ('open', 'pending', 'link_ready', 'sent', 'failed', 'no_account', 'expired'));

-- أي طلب لسه مااتحلّش وعدّى 7 أيام يتقفل، ومبيتبعتش أبدًا
update public.password_reset_requests
set status = 'expired',
    note = coalesce(nullif(note, ''), 'طلب قديم — اتحل أو انتهت صلاحيته'),
    recovery_link = null,
    updated_at = now()
where status in ('open', 'pending', 'link_ready', 'failed', 'no_account')
  and created_at < now() - interval '7 days';
