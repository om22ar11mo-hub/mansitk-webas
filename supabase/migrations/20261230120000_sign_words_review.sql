-- شغّله مرة من Supabase SQL Editor (ينفع يتكرر)
-- ١) قفل الثغرة: الطالب ما يقدرش يعتمد إشارته بنفسه، والاعتماد للأدمن بس
drop function if exists public.sign_prototypes_autoapprove() cascade;
drop policy if exists "sign prototypes insert" on public.sign_prototypes;
create policy "sign prototypes insert" on public.sign_prototypes for insert to authenticated
  with check (created_by = auth.uid() and status = 'pending');
drop policy if exists "sign prototypes update" on public.sign_prototypes;
create policy "sign prototypes update" on public.sign_prototypes for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ٢) كلمات الحركة الجديدة
create table if not exists public.sign_words (
  id uuid primary key default gen_random_uuid(),
  word text not null check (char_length(btrim(word)) between 1 and 40),
  takes jsonb not null check (jsonb_typeof(takes) = 'array' and jsonb_array_length(takes) = 3 and pg_column_size(takes) < 300000),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);
alter table public.sign_words enable row level security;
grant select, insert, update, delete on public.sign_words to authenticated;
drop policy if exists "sw read" on public.sign_words;
create policy "sw read" on public.sign_words for select to authenticated
  using (status = 'approved' or created_by = auth.uid() or public.is_admin());
drop policy if exists "sw insert" on public.sign_words;
create policy "sw insert" on public.sign_words for insert to authenticated
  with check (created_by = auth.uid() and status = 'pending');
drop policy if exists "sw update" on public.sign_words;
create policy "sw update" on public.sign_words for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "sw delete" on public.sign_words;
create policy "sw delete" on public.sign_words for delete to authenticated
  using (created_by = auth.uid() or public.is_admin());
