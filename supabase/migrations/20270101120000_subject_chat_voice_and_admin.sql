-- ١) تسجيل الصوت في دردشة المواد: بنخزّن مسار الملف عشان الطالب يسمع رسالته تاني
alter table public.subject_chat_messages add column if not exists audio_path text;
alter table public.subject_chat_messages add column if not exists audio_mime text;

-- ٢) بكت صوت خاص (مش عام) — كل ملف جوه فولدر صاحبه
insert into storage.buckets (id, name, public)
values ('voice-notes', 'voice-notes', false)
on conflict (id) do nothing;

drop policy if exists "voice notes read own" on storage.objects;
create policy "voice notes read own" on storage.objects
  for select to authenticated
  using (bucket_id = 'voice-notes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "voice notes insert own" on storage.objects;
create policy "voice notes insert own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'voice-notes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "voice notes delete own" on storage.objects;
create policy "voice notes delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'voice-notes' and (storage.foldername(name))[1] = auth.uid()::text);

-- ٣) الأدمن يشوف دردشات المواد (متابعة المحتوى) — سياسة إضافية بتتضافر مع سياسة صاحب الرسالة
drop policy if exists "subject_chat_messages admin read" on public.subject_chat_messages;
create policy "subject_chat_messages admin read" on public.subject_chat_messages
  for select to authenticated using (is_admin());

drop policy if exists "subject_chats admin read" on public.subject_chats;
create policy "subject_chats admin read" on public.subject_chats
  for select to authenticated using (is_admin());
