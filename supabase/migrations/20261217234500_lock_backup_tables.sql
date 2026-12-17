-- جداول الباك أب في public كانت من غير RLS ومسموحة للـanon.
-- الهدف: صفر وصول من anon/authenticated. البيانات بتتقرا من لوحة Supabase بس.
do $$ declare t text; begin
  foreach t in array array['videos_backup_20261217','youtube_links_backup_20261217',
    'materials_backup_20261217','subjects_backup_20261217','books_subject_backup_20261217'] loop
    if exists (select 1 from pg_tables where schemaname='public' and tablename=t) then
      execute format('alter table public.%I enable row level security', t);
      execute format('revoke all on public.%I from anon, authenticated', t);
    end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
