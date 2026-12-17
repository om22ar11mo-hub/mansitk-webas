-- حقول قسم المراجعات: المسار (نظام) / السنة الدراسية / نوع المراجعة / ملاحظة،
-- مع جداول نسخة احتياطية قبل الاستيراد.

alter table public.videos add column if not exists system text;
alter table public.videos add column if not exists year text;
alter table public.videos add column if not exists review_type text;
alter table public.videos add column if not exists note text;

-- المسار: بكالوريا / أزهر، وأي قيمة تانية تفضل null (مش بنخمّن "عام")
alter table public.videos drop constraint if exists videos_system_check;
alter table public.videos
  add constraint videos_system_check
  check (system is null or system in ('البكالوريا', 'الأزهر'));

create index if not exists videos_system_idx on public.videos (system);
create index if not exists videos_year_idx on public.videos (year);
create index if not exists videos_review_type_idx on public.videos (review_type);
create index if not exists videos_grade_term_idx on public.videos (grade, term);

-- نسخ احتياطية قبل الاستيراد (اتعملت من SQL Editor قبل التعديل)
create table if not exists public.videos_backup_20261217 as select * from public.videos;
create table if not exists public.youtube_links_backup_20261217 as select * from public.youtube_links;
create table if not exists public.materials_backup_20261217 as select * from public.materials;
create table if not exists public.subjects_backup_20261217 as select * from public.subjects;
create table if not exists public.books_subject_backup_20261217 as select * from public.books;

notify pgrst, 'reload schema';
