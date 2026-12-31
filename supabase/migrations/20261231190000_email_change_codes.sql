-- أكواد تأكيد تغيير/إضافة إيميل الطالب من التطبيق
create table if not exists public.email_change_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  email text not null,            -- الإيميل الجديد المطلوب تأكيده (lowercase)
  code_hash text not null,        -- HMAC-SHA256
  expires_at timestamptz not null,
  attempts int not null default 0,
  used_at timestamptz,
  ip text,
  created_at timestamptz not null default now()
);

create index if not exists idx_email_change_codes_user
  on public.email_change_codes (user_id, created_at desc);

alter table public.email_change_codes enable row level security;
revoke all on public.email_change_codes from anon, authenticated;

-- هل الإيميل مستخدم على حساب تاني؟ (بيشوف profiles.notify_email + auth.users.email)
create or replace function public.email_in_use(_email text, _user_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
           select 1 from public.profiles p
           where p.id <> _user_id and lower(coalesce(p.notify_email,'')) = lower(_email)
         )
      or exists (
           select 1 from auth.users u
           where u.id <> _user_id and lower(coalesce(u.email,'')) = lower(_email)
         );
$$;

revoke all on function public.email_in_use(text, uuid) from public, anon, authenticated;
