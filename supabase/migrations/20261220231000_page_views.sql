-- عدّاد زيارات بسيط للصفحات العامة: مسار + زائر ولا مسجل + وقت. مفيش IP ولا بيانات شخصية.
create table if not exists public.page_views (
  id bigserial primary key,
  path text not null,
  is_guest boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists page_views_created_idx on public.page_views (created_at desc);
alter table public.page_views enable row level security;
grant insert on public.page_views to anon, authenticated;
grant usage, select on sequence public.page_views_id_seq to anon, authenticated;
drop policy if exists pv_insert on public.page_views;
create policy pv_insert on public.page_views for insert to anon, authenticated with check (true);
