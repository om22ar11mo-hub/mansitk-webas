-- بنك أسئلة حقيقي من كتب المكتبة: كل سؤال مربوط بالكتاب والصفحة والوحدة
create table if not exists public.book_questions (
  id uuid primary key default gen_random_uuid(),
  book_id uuid,
  book_title text not null,
  subject text,
  grade text,
  unit text,
  page integer,
  question text not null,
  choices jsonb not null default '[]'::jsonb,
  answer integer not null default 0,
  why text,
  created_at timestamptz not null default now()
);

create index if not exists book_questions_lookup_idx
  on public.book_questions (subject, grade, unit);

grant select on public.book_questions to authenticated;
grant all on public.book_questions to service_role;

alter table public.book_questions enable row level security;

drop policy if exists book_questions_read on public.book_questions;
create policy book_questions_read on public.book_questions
  for select using (true);
