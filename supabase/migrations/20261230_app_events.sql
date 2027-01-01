-- أحداث تطبيق الموبايل: تنزيل الـAPK من الموقع + أول تشغيل على كل جهاز.
-- الغرض: نعرف كام واحد نزّل التطبيق وكام واحد ركّبه فعلًا.
create table if not exists public.app_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('download', 'install')),
  device_id text,
  phone text,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists app_events_kind_created_idx on public.app_events (kind, created_at desc);

-- التركيب بيتسجل مرة واحدة لكل جهاز
create unique index if not exists app_events_install_device_uniq
  on public.app_events (device_id) where kind = 'install' and device_id is not null;

alter table public.app_events enable row level security;
-- مفيش أي policy: القراءة والكتابة بالسيرفر (service role) بس.
