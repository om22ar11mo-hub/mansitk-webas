-- أنواع ملفات جديدة في المكتبة: «مراجعة» و«ملخص» (ملفات تليجرام الـ25)
alter table public.books drop constraint if exists books_material_type_check;
alter table public.books
  add constraint books_material_type_check
  check (material_type in ('كتاب', 'تقييمات الوزارة', 'مواصفات امتحانية', 'تقييمات أسبوعية', 'حلول التقييمات', 'مراجعة', 'ملخص', 'تقييمات'));
create index if not exists books_material_type_idx on public.books (material_type);
notify pgrst, 'reload schema';
