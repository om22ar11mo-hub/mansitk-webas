-- دردشة المواد: الطالب بيضيف مادة زي ما بيضيف صاحب، وبعدين يشرح فيها بالمايك أو بالكتابة.
create table if not exists public.subject_chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  created_at timestamptz not null default now(),
  unique (user_id, subject)
);

create table if not exists public.subject_chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  role text not null check (role in ('user', 'assistant')),
  text text not null,
  created_at timestamptz not null default now()
);

create index if not exists subject_chat_messages_lookup
  on public.subject_chat_messages (user_id, subject, created_at);

alter table public.subject_chats enable row level security;
alter table public.subject_chat_messages enable row level security;

drop policy if exists "subject_chats own" on public.subject_chats;
create policy "subject_chats own" on public.subject_chats
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "subject_chat_messages own" on public.subject_chat_messages;
create policy "subject_chat_messages own" on public.subject_chat_messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
