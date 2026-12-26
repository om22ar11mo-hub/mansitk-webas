-- إغلاق جداول النسخ الاحتياطية القديمة (كانت RLS متعطّلة ومتاحة للزوار)
alter table if exists public.books_archived_20261221 enable row level security;
alter table if exists public.videos_archived_20261218 enable row level security;
revoke all on public.books_archived_20261221 from anon, authenticated;
revoke all on public.videos_archived_20261218 from anon, authenticated;
grant all on public.books_archived_20261221 to service_role;
grant all on public.videos_archived_20261218 to service_role;
-- health_stats بتفضح حجم الداتابيز وعدد الاتصالات لأي زائر
revoke execute on function public.health_stats() from public, anon, authenticated;
grant execute on function public.health_stats() to service_role;
