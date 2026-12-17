-- صفحات عامة للكتب: سلاج قصير ثابت + عدد الصفحات
alter table public.books add column if not exists slug text;
alter table public.books add column if not exists pages integer;

-- سلاج قصير (10 حروف) من الـid — ثابت ومش بيتغير
update public.books
set slug = substr(md5(id::text), 1, 10)
where slug is null or btrim(slug) = '';

create unique index if not exists books_slug_key on public.books (slug);

-- أي كتاب جديد ياخد سلاج تلقائي
create or replace function public.books_set_slug()
returns trigger
language plpgsql
as $$
begin
  if new.slug is null or btrim(new.slug) = '' then
    new.slug := substr(md5(new.id::text), 1, 10);
  end if;
  return new;
end;
$$;

drop trigger if exists books_slug_trigger on public.books;
create trigger books_slug_trigger
before insert or update on public.books
for each row execute function public.books_set_slug();
