-- تصنيف الفيديوهات والكورسات بنفس قيم الكتب (صف / مادة / مسار / ترم)،
-- وربط الملف بفيديو معيّن بدل ما كل الملفات تحت الكورس خلط.

alter table public.videos add column if not exists grade text;
alter table public.videos add column if not exists subject_id uuid references public.subjects(id) on delete set null;
alter table public.videos add column if not exists section text;
alter table public.videos add column if not exists term text;

alter table public.courses add column if not exists grade text;
alter table public.courses add column if not exists subject_id uuid references public.subjects(id) on delete set null;
alter table public.courses add column if not exists section text;
alter table public.courses add column if not exists term text;

alter table public.materials add column if not exists video_id uuid references public.videos(id) on delete set null;

create index if not exists videos_grade_idx on public.videos (grade);
create index if not exists videos_subject_idx on public.videos (subject_id);
create index if not exists videos_term_idx on public.videos (term);
create index if not exists videos_section_idx on public.videos (section);
create index if not exists materials_video_idx on public.materials (video_id);
create index if not exists courses_grade_idx on public.courses (grade);
create index if not exists courses_subject_idx on public.courses (subject_id);

-- نفس قايمة الصفوف والترمات اللي في books بالظبط
alter table public.videos drop constraint if exists videos_grade_check;
alter table public.videos
  add constraint videos_grade_check
  check (
    grade is null or grade in (
      'الصف الأول الابتدائي', 'الصف الثاني الابتدائي', 'الصف الثالث الابتدائي',
      'الصف الرابع الابتدائي', 'الصف الخامس الابتدائي', 'الصف السادس الابتدائي',
      'الصف الأول الإعدادي', 'الصف الثاني الإعدادي', 'الصف الثالث الإعدادي',
      'الصف الأول الثانوي', 'الصف الثاني الثانوي', 'الصف الثالث الثانوي'
    )
  );

alter table public.videos drop constraint if exists videos_term_check;
alter table public.videos
  add constraint videos_term_check
  check (term is null or term in ('الترم الأول', 'الترم الثاني', 'العام الدراسي كامل'));

alter table public.courses drop constraint if exists courses_grade_check;
alter table public.courses
  add constraint courses_grade_check
  check (
    grade is null or grade in (
      'الصف الأول الابتدائي', 'الصف الثاني الابتدائي', 'الصف الثالث الابتدائي',
      'الصف الرابع الابتدائي', 'الصف الخامس الابتدائي', 'الصف السادس الابتدائي',
      'الصف الأول الإعدادي', 'الصف الثاني الإعدادي', 'الصف الثالث الإعدادي',
      'الصف الأول الثانوي', 'الصف الثاني الثانوي', 'الصف الثالث الثانوي'
    )
  );

alter table public.courses drop constraint if exists courses_term_check;
alter table public.courses
  add constraint courses_term_check
  check (term is null or term in ('الترم الأول', 'الترم الثاني', 'العام الدراسي كامل'));
