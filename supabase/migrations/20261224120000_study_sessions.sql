-- دقايق المذاكرة: صف واحد لكل (طالب، يوم، مادة) — بيتحدّث مع كل دقيقة بتتسجل.
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  subject text not null,
  minutes integer not null default 0 check (minutes >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, day, subject)
);

create index if not exists study_sessions_user_day_idx
  on public.study_sessions (user_id, day desc);

alter table public.study_sessions enable row level security;

drop policy if exists "study sessions own read" on public.study_sessions;
create policy "study sessions own read" on public.study_sessions
  for select using (auth.uid() = user_id);

drop policy if exists "study sessions own insert" on public.study_sessions;
create policy "study sessions own insert" on public.study_sessions
  for insert with check (auth.uid() = user_id);

drop policy if exists "study sessions own update" on public.study_sessions;
create policy "study sessions own update" on public.study_sessions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "study sessions own delete" on public.study_sessions;
create policy "study sessions own delete" on public.study_sessions
  for delete using (auth.uid() = user_id);
