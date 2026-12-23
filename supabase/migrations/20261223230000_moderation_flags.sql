-- كاشف التنمر: كل رسالة اتفحصت واتضح إنها إساءة بتتسجل هنا، والتحذير/الحظر بيتاخد عليها.
create table if not exists public.moderation_flags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  text text not null,
  verdict text not null default 'bullying',
  severity integer not null default 1,
  reason text,
  categories jsonb,
  action text not null default 'warn',
  created_at timestamptz not null default now()
);

create index if not exists moderation_flags_user_idx
  on public.moderation_flags (user_id, created_at desc);

alter table public.moderation_flags enable row level security;

drop policy if exists "moderation own read" on public.moderation_flags;
create policy "moderation own read" on public.moderation_flags
  for select using (auth.uid() = user_id or public.is_admin());
