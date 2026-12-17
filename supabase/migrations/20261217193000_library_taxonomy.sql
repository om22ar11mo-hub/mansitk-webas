-- تقسيم المكتبة (نسخة نهائية): بُعد المادة كجدول مضبوط + أعمدة تصنيف على books.
-- مبني على اللي موجود فعلاً: GRADES و TRACKS في الكود، و profiles.grade/track.
-- idempotent: ينفع يتنفذ أكتر من مرة.

-- 1) جدول المواد (قيمة مضبوطة بدل نص حر)
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

alter table public.subjects enable row level security;

drop policy if exists subjects_read on public.subjects;
create policy subjects_read on public.subjects
  for select to authenticated using (true);

drop policy if exists subjects_admin_write on public.subjects;
create policy subjects_admin_write on public.subjects
  for all to authenticated
  using (exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'admin'))
  with check (exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'admin'));

-- 2) أعمدة التصنيف على الكتب
alter table public.books add column if not exists section text;
alter table public.books add column if not exists subject_id uuid references public.subjects(id) on delete set null;
alter table public.books add column if not exists term text;

create index if not exists books_subject_idx on public.books (subject_id);
create index if not exists books_section_idx on public.books (section);
create index if not exists books_term_idx on public.books (term);

-- 3) قيم النوع متوافقة مع TRACKS (+ "عام" للكتب اللي لسه من غير تصنيف)
alter table public.books drop constraint if exists books_book_type_check;
alter table public.books
  add constraint books_book_type_check
  check (book_type in ('عام', 'الثانوية العامة', 'البكالوريا', 'الأزهر'));

alter table public.books drop constraint if exists books_term_check;
alter table public.books
  add constraint books_term_check
  check (term is null or term in ('الترم الأول', 'الترم الثاني'));

-- 4) نعبّي المواد من نصوص الكتب الحالية ونربطها (من غير ما نغيّر أي كتاب)
insert into public.subjects (name)
select distinct btrim(subject) from public.books
where subject is not null and btrim(subject) <> ''
on conflict (name) do nothing;

update public.books b
set subject_id = s.id
from public.subjects s
where b.subject_id is null and btrim(b.subject) = s.name;

-- 5) دالة واحدة تضبط تصنيف كتاب مع التحقق من القيم (أدمن فقط)
create or replace function public.set_book_taxonomy(
  p_book_id uuid,
  p_grade text default null,
  p_book_type text default null,
  p_section text default null,
  p_subject_name text default null,
  p_term text default null
) returns public.books
language plpgsql
security definer
set search_path = public
as $$
declare
  v_subject_id uuid;
  v_row public.books;
begin
  if not exists (
    select 1 from public.user_roles r
    where r.user_id = auth.uid() and r.role = 'admin'
  ) then
    raise exception 'غير مصرح';
  end if;

  if p_subject_name is not null and btrim(p_subject_name) <> '' then
    insert into public.subjects (name) values (btrim(p_subject_name))
    on conflict (name) do update set name = excluded.name
    returning id into v_subject_id;
  end if;

  update public.books set
    grade = case when p_grade is null then grade
                 when btrim(p_grade) = '' then null
                 else btrim(p_grade) end,
    book_type = case when p_book_type is null then book_type
                     when btrim(p_book_type) = '' then 'عام'
                     else btrim(p_book_type) end,
    section = case when p_section is null then section
                   when btrim(p_section) = '' then null
                   else btrim(p_section) end,
    subject_id = case when p_subject_name is null then subject_id
                      when btrim(p_subject_name) = '' then null
                      else v_subject_id end,
    term = case when p_term is null then term
                when btrim(p_term) = '' then null
                else btrim(p_term) end
  where id = p_book_id
  returning * into v_row;

  if v_row.id is null then
    raise exception 'الكتاب غير موجود';
  end if;

  return v_row;
end;
$$;

revoke all on function public.set_book_taxonomy(uuid, text, text, text, text, text) from public;
grant execute on function public.set_book_taxonomy(uuid, text, text, text, text, text) to authenticated;
