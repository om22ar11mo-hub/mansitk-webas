-- نوع ملف جديد: حلول التقييمات + ملاحظة تظهر للطالب على الكارت
alter table public.books add column if not exists note text;

alter table public.books drop constraint if exists books_material_type_check;
alter table public.books
  add constraint books_material_type_check
  check (material_type in ('كتاب', 'تقييمات الوزارة', 'مواصفات امتحانية', 'تقييمات أسبوعية', 'حلول التقييمات'));
