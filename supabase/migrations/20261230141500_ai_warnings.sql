-- تحذيرات الألفاظ في دردشة المواد/الزميل: ٣ تحذيرات بتوقف دردشة المساعدين بس،
-- والحساب بيفضل شغال. الطالب يقدر يقرا تحذيراته وما يقدرش يمسحها.
create table if not exists public.ai_warnings (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  subject text not null,
  created_at timestamptz not null default now()
);
alter table public.ai_warnings enable row level security;
revoke all on public.ai_warnings from anon, authenticated;
grant select, insert on public.ai_warnings to authenticated;
drop policy if exists "own warnings read" on public.ai_warnings;
create policy "own warnings read" on public.ai_warnings for select to authenticated using (user_id = auth.uid());
drop policy if exists "own warnings add" on public.ai_warnings;
create policy "own warnings add" on public.ai_warnings for insert to authenticated with check (user_id = auth.uid());
