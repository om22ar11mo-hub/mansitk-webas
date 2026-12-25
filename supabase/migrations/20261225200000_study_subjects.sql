-- مواد الطالب في مساعد الدراسة: كل مادة بنظامها وصفها ونطاق الامتحان (ترم/وحدة)
create table if not exists public.study_subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  system text,
  grade text,
  scope text not null default 'term1',
  unit text,
  created_at timestamptz not null default now()
);

create index if not exists study_subjects_user_idx
  on public.study_subjects (user_id, created_at desc);

grant select, insert, update, delete on public.study_subjects to authenticated;
grant all on public.study_subjects to service_role;

alter table public.study_subjects enable row level security;

drop policy if exists study_subjects_owner_all on public.study_subjects;
create policy study_subjects_owner_all on public.study_subjects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
