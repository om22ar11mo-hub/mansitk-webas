-- إحصائيات الكتب والمراجعات: صف لكل مشاهدة/تحميل، عشان نعرف مين فتح إيه وامتى.
-- additive بس: مفيش أي تعديل على جداول موجودة، والعدادات القديمة في books زي ما هي.
create table if not exists public.book_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  event_type text not null check (event_type in ('view', 'download')),
  session_id text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists book_events_book_created_idx on public.book_events (book_id, created_at desc);
create index if not exists book_events_user_created_idx on public.book_events (user_id, created_at desc);
create index if not exists book_events_created_idx on public.book_events (created_at desc);
create index if not exists book_events_type_created_idx on public.book_events (event_type, created_at desc);

-- مشاهدة واحدة بس لكل طالب لكل كتاب في الجلسة الواحدة
create unique index if not exists book_events_view_once_per_session
  on public.book_events (user_id, book_id, session_id)
  where event_type = 'view';

alter table public.book_events enable row level security;

-- القراءة للأدمن بس. مفيش سياسة إدخال: الأحداث بتتكتب من السيرفر بمفتاح الخدمة،
-- فمحدش يقدر يزوّر مشاهدة أو تحميل من المتصفح.
drop policy if exists "book_events admin read" on public.book_events;
create policy "book_events admin read" on public.book_events
  for select to authenticated using (public.is_admin());

-- صلاحيات PostgREST: القراءة للطلبة المسجلين (والـRLS بتحصرها على الأدمن)،
-- والكتابة للسيرفر بمفتاح الخدمة بس.
grant select on public.book_events to authenticated;
grant all on public.book_events to service_role;
