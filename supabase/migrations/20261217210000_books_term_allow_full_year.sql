-- السماح بكتب مش مقسومة على ترم (مناهج الأزهر: العام الدراسي كامل)
alter table public.books drop constraint if exists books_term_check;
alter table public.books
  add constraint books_term_check
  check (term is null or term in ('الترم الأول', 'الترم الثاني', 'العام الدراسي كامل'));
