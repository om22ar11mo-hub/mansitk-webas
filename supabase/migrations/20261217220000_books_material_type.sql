-- نوع الملف في المكتبة: كتاب دراسي / تقييمات الوزارة / مواصفات امتحانية / تقييمات أسبوعية
alter table public.books add column if not exists material_type text not null default 'كتاب';
alter table public.books drop constraint if exists books_material_type_check;
alter table public.books
  add constraint books_material_type_check
  check (material_type in ('كتاب', 'تقييمات الوزارة', 'مواصفات امتحانية', 'تقييمات أسبوعية'));
create index if not exists books_material_type_idx on public.books (material_type);
