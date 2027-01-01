-- كل كتاب جديد يتسجل في سجل النشاط مهما كانت طريقة رفعه (لوحة التحكم أو سكربت).
-- قبل كده كان التسجيل بيحصل من المتصفح بس، فالكتب اللي بترفع بسكربت مكانت بتتسجل.
create or replace function public.log_book_upload()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.activity (user_id, event, detail)
  values (
    coalesce(
      case
        when new.created_by ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          then new.created_by::uuid
        else null
      end,
      auth.uid()
    ),
    'رفع كتاب',
    new.title
  );
  return new;
end;
$$;

drop trigger if exists trg_log_book_upload on public.books;
create trigger trg_log_book_upload
after insert on public.books
for each row execute function public.log_book_upload();
