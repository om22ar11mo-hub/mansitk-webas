-- رياكشنز على رسائل الشات العام: إيموجي واحد لكل مستخدم لكل رسالة.
create table if not exists public.chat_reactions (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 8),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create index if not exists chat_reactions_message_idx on public.chat_reactions (message_id);
grant select, insert, update, delete on public.chat_reactions to authenticated;
alter table public.chat_reactions enable row level security;

drop policy if exists "chat_reactions read" on public.chat_reactions;
create policy "chat_reactions read" on public.chat_reactions
  for select to authenticated
  using (not exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.banned, false)));

drop policy if exists "chat_reactions insert own" on public.chat_reactions;
create policy "chat_reactions insert own" on public.chat_reactions
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "chat_reactions update own" on public.chat_reactions;
create policy "chat_reactions update own" on public.chat_reactions
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "chat_reactions delete own" on public.chat_reactions;
create policy "chat_reactions delete own" on public.chat_reactions
  for delete to authenticated using (auth.uid() = user_id);

do $$
begin
  alter publication supabase_realtime add table public.chat_reactions;
exception when duplicate_object then null;
end $$;
