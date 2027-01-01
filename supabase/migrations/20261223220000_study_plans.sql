-- مساعد الدراسة الشخصي: بيحفظ درجات الطالب والخطة اللي اتولدت من الذكاء الاصطناعي.
create table if not exists public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  grades jsonb not null,
  hours_per_day numeric not null default 2,
  days_per_week integer not null default 6,
  focus_subject text,
  plan jsonb not null,
  source text not null default 'rules',
  created_at timestamptz not null default now()
);

create index if not exists study_plans_user_created_idx
  on public.study_plans (user_id, created_at desc);

alter table public.study_plans enable row level security;

drop policy if exists "study plans own read" on public.study_plans;
create policy "study plans own read" on public.study_plans
  for select using (auth.uid() = user_id);

drop policy if exists "study plans own insert" on public.study_plans;
create policy "study plans own insert" on public.study_plans
  for insert with check (auth.uid() = user_id);

drop policy if exists "study plans own delete" on public.study_plans;
create policy "study plans own delete" on public.study_plans
  for delete using (auth.uid() = user_id);
