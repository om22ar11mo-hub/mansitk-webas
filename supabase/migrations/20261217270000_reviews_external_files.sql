-- ملفات المراجعات بقت لينك خارجي (درايف/ميديا فاير) بدل ما نرفع محتوى مش بتاعنا،
-- والمدرس ممكن يكون من غير لينك قناة، والمسار بيقبل «غير محدد» صريحة.

alter table public.materials add column if not exists external_file_url text;
alter table public.materials alter column file_url drop not null;
create index if not exists materials_external_file_idx on public.materials (external_file_url);

alter table public.youtube_links alter column url drop not null;

alter table public.videos drop constraint if exists videos_system_check;
alter table public.videos
  add constraint videos_system_check
  check (system is null or system in ('البكالوريا', 'الأزهر', 'غير محدد'));

-- مادة جديدة لقسم المراجعات
insert into public.subjects (name)
select 'مواد شرعية'
where not exists (select 1 from public.subjects where name = 'مواد شرعية');

notify pgrst, 'reload schema';
