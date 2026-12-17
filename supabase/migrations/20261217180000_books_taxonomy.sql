-- تقسيم المكتبة: الصف الدراسي ونوع التعليم لكل كتاب.
-- idempotent: ينفع يتنفذ أكتر من مرة. الكتب الحالية (46) بتاخد النوع "عام"
-- والصف بيفضل فاضي لحد ما حد يحدده، فمفيش كتاب بيختفي من المكتبة.

alter table public.books add column if not exists grade text;
alter table public.books add column if not exists book_type text not null default 'عام';

create index if not exists books_grade_idx on public.books (grade);
create index if not exists books_type_idx on public.books (book_type);

alter table public.books drop constraint if exists books_book_type_check;
alter table public.books
  add constraint books_book_type_check
  check (book_type in ('عام', 'بكالوريا', 'أزهر'));

-- الصفوف المسموحة هي نفس قيم profiles.grade (من lib/consts.ts)، وأي قيمة
-- تانية بتترفض.
alter table public.books drop constraint if exists books_grade_check;
alter table public.books
  add constraint books_grade_check
  check (
    grade is null
    or grade in (
      'الصف الأول الابتدائي', 'الصف الثاني الابتدائي', 'الصف الثالث الابتدائي',
      'الصف الرابع الابتدائي', 'الصف الخامس الابتدائي', 'الصف السادس الابتدائي',
      'الصف الأول الإعدادي', 'الصف الثاني الإعدادي', 'الصف الثالث الإعدادي',
      'الصف الأول الثانوي', 'الصف الثاني الثانوي', 'الصف الثالث الثانوي'
    )
  );

-- ملاحظة: مفيش جداول جديدة هنا، فسياسات RLS بتاعة books زي ما هي
-- (القراءة للمسجلين، والكتابة للأدمن فقط).
