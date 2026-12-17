-- المنصة ثانوي بس: الصفوف بقت 3 صفوف، والأنظمة اتظبطت حسب الصف.
-- 1) الصفوف: شيل الابتدائي والإعدادي من قيود books/videos/courses.
-- 2) الأنظمة في books: أولى وتانية = بكالوريا أو أزهر، تالتة = الثانوية العامة أو بكالوريا أو أزهر.
--    "عام" مسموح بس للكتب اللي لسه من غير صف (قيمة مؤقتة لحد ما تتصنّف).
-- idempotent: ينفع يتنفذ أكتر من مرة.

update public.videos set grade = null
where grade is not null and grade not in ('الصف الأول الثانوي', 'الصف الثاني الثانوي', 'الصف الثالث الثانوي');

update public.courses set grade = null
where grade is not null and grade not in ('الصف الأول الثانوي', 'الصف الثاني الثانوي', 'الصف الثالث الثانوي');

update public.books set grade = null
where grade is not null and grade not in ('الصف الأول الثانوي', 'الصف الثاني الثانوي', 'الصف الثالث الثانوي');

alter table public.videos drop constraint if exists videos_grade_check;
alter table public.videos
  add constraint videos_grade_check
  check (grade is null or grade in ('الصف الأول الثانوي', 'الصف الثاني الثانوي', 'الصف الثالث الثانوي'));

alter table public.courses drop constraint if exists courses_grade_check;
alter table public.courses
  add constraint courses_grade_check
  check (grade is null or grade in ('الصف الأول الثانوي', 'الصف الثاني الثانوي', 'الصف الثالث الثانوي'));

alter table public.books drop constraint if exists books_grade_check;
alter table public.books
  add constraint books_grade_check
  check (grade is null or grade in ('الصف الأول الثانوي', 'الصف الثاني الثانوي', 'الصف الثالث الثانوي'));

-- أولى وتانية: مفيش "الثانوية العامة" ولا "عام"
update public.books set book_type = 'البكالوريا'
where grade in ('الصف الأول الثانوي', 'الصف الثاني الثانوي') and book_type = 'الثانوية العامة';

alter table public.books drop constraint if exists books_book_type_check;
alter table public.books
  add constraint books_book_type_check
  check (
    book_type in ('البكالوريا', 'الثانوية العامة', 'الأزهر')
    or (book_type = 'عام' and grade is null)
  );

notify pgrst, 'reload schema';
