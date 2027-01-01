-- سجل الدرجات: كل إدخال بيتحفظ بتاريخه، مش بيكتب فوق اللي قبله.
create table if not exists public.study_grades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject text not null,
  score numeric not null,
  max numeric not null check (max > 0),
  pct integer not null,
  recorded_at timestamptz not null default now(),
  source text not null default 'manual'
);

create index if not exists study_grades_user_subject_idx
  on public.study_grades (user_id, subject, recorded_at desc);

alter table public.study_grades enable row level security;

drop policy if exists "study grades own read" on public.study_grades;
create policy "study grades own read" on public.study_grades
  for select using (auth.uid() = user_id);

drop policy if exists "study grades own insert" on public.study_grades;
create policy "study grades own insert" on public.study_grades
  for insert with check (auth.uid() = user_id);

drop policy if exists "study grades own delete" on public.study_grades;
create policy "study grades own delete" on public.study_grades
  for delete using (auth.uid() = user_id);
