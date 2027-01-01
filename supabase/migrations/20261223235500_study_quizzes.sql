-- «امتحن نفسك»: كل امتحان بيتحفظ بأسئلته وإجاباته ونتيجته، ونتيجته بتتحول لدرجة في سجل التقدم.
create table if not exists public.study_quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject text not null,
  question_count integer not null,
  minutes integer not null,
  questions jsonb not null,
  answers jsonb,
  score numeric,
  max numeric,
  pct integer,
  feedback jsonb,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists study_quizzes_user_idx
  on public.study_quizzes (user_id, created_at desc);

alter table public.study_quizzes enable row level security;

drop policy if exists "study quizzes own read" on public.study_quizzes;
create policy "study quizzes own read" on public.study_quizzes
  for select using (auth.uid() = user_id);

drop policy if exists "study quizzes own insert" on public.study_quizzes;
create policy "study quizzes own insert" on public.study_quizzes
  for insert with check (auth.uid() = user_id);

drop policy if exists "study quizzes own update" on public.study_quizzes;
create policy "study quizzes own update" on public.study_quizzes
  for update using (auth.uid() = user_id);
