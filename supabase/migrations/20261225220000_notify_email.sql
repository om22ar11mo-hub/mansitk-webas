-- إيميل الاستعادة: الطالب يوثّقه بكود من جوه حسابه، وبعدها لينك استرجاع الباسورد
-- يتبعت أوتوماتيك عليه هو بس. الحسابات اللي مالهاش إيميل موثّق تفضل في صندوق الإدارة.
alter table public.profiles
  add column if not exists notify_email text,
  add column if not exists notify_email_verified_at timestamptz;

create table if not exists public.email_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  code text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists email_verifications_user_idx
  on public.email_verifications (user_id, created_at desc);

grant select, insert, update on public.email_verifications to authenticated;
grant all on public.email_verifications to service_role;

alter table public.email_verifications enable row level security;

drop policy if exists email_verifications_owner on public.email_verifications;
create policy email_verifications_owner on public.email_verifications
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
