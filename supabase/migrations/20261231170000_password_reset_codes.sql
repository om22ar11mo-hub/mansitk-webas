-- أكواد استعادة كلمة السر من التطبيق (٦ أرقام على الإيميل المتحقق)
create table if not exists public.password_reset_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  identifier text not null,          -- الرقم أو الإيميل اللي الطالب كتبه (نورمّل)
  email text not null,               -- الإيميل المتحقق اللي الكود اتبعت عليه
  code_hash text not null,           -- HMAC-SHA256 (مش الكود نفسه)
  expires_at timestamptz not null,
  attempts int not null default 0,
  used_at timestamptz,
  ip text,
  created_at timestamptz not null default now()
);

create index if not exists idx_pwreset_codes_lookup
  on public.password_reset_codes (identifier, created_at desc);

create index if not exists idx_pwreset_codes_user
  on public.password_reset_codes (user_id, created_at desc);

alter table public.password_reset_codes enable row level security;
-- مفيش أي policy: الخدمة بس (service role) اللي تقرا أو تكتب
revoke all on public.password_reset_codes from anon, authenticated;
