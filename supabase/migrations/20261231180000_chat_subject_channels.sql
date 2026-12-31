-- قنوات دردشة لكل مادة: عمود subject على chat_messages
-- null = القناة العامة (كل الرسائل القديمة تفضل زي ما هي)
alter table public.chat_messages add column if not exists subject text;

create index if not exists idx_chat_messages_subject
  on public.chat_messages (subject, created_at desc);

-- سياسات مقيِّدة (restrictive) بتتضافر مع السياسات القديمة بدل ما تلغيها:
-- الطالب يقرا/يكتب في القناة العامة أو قناة مادة من موادّه، والأدمن كل حاجة.
drop policy if exists "chat subject read scope" on public.chat_messages;
create policy "chat subject read scope" on public.chat_messages
  as restrictive for select to authenticated
  using (
    subject is null
    or is_admin()
    or subject in (select s.subject from public.study_subjects s where s.user_id = auth.uid())
  );

drop policy if exists "chat subject write scope" on public.chat_messages;
create policy "chat subject write scope" on public.chat_messages
  as restrictive for insert to authenticated
  with check (
    subject is null
    or is_admin()
    or subject in (select s.subject from public.study_subjects s where s.user_id = auth.uid())
  );
