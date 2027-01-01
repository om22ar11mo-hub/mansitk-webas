-- تنفيذ الحظر فعليًا: المحظور مايقراش ولا بيكتب أي حاجة، وجلسته تتلغي لحظة الحظر
-- 1) دالة is_banned() بتتقرا جوه سياسات RLS
create or replace function public.is_banned()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce((select p.banned from public.profiles p where p.id = auth.uid()), false);
$$;
revoke execute on function public.is_banned() from public;
grant execute on function public.is_banned() to authenticated, anon, service_role;

-- 2) دالة بيستخدمها فورم الدخول عشان يقول للطالب إن حسابه معلّق
--    (لأن جدول profiles نفسه بقى مقفول على المحظور)
create or replace function public.am_i_banned()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce((select p.banned from public.profiles p where p.id = auth.uid()), false);
$$;
revoke execute on function public.am_i_banned() from public;
grant execute on function public.am_i_banned() to authenticated, anon, service_role;

-- 3) إلغاء جلسات مستخدم (refresh tokens + sessions) — للأدمن أو للسيرفر
create or replace function public.revoke_user_sessions(_target uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'Forbidden';
  end if;
  delete from auth.refresh_tokens where user_id = _target::text;
  delete from auth.sessions where user_id = _target;
end;
$$;
revoke execute on function public.revoke_user_sessions(uuid) from public;
grant execute on function public.revoke_user_sessions(uuid) to authenticated, service_role;

-- 4) الحظر بيلغي الجلسة على طول
create or replace function public.set_student_banned(_target uuid, _banned boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'Forbidden';
  end if;
  update public.profiles set banned = _banned where id = _target;
  if _banned then
    delete from auth.refresh_tokens where user_id = _target::text;
    delete from auth.sessions where user_id = _target;
  end if;
end;
$$;
revoke execute on function public.set_student_banned(uuid, boolean) from public, anon;
grant execute on function public.set_student_banned(uuid, boolean) to authenticated, service_role;

-- 5) سياسة restrictive على كل جدول مهم: المحظور ممنوع يقرا أو يكتب

drop policy if exists "banned blocked" on public.books;
create policy "banned blocked" on public.books as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.videos;
create policy "banned blocked" on public.videos as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.course_videos;
create policy "banned blocked" on public.course_videos as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.courses;
create policy "banned blocked" on public.courses as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.materials;
create policy "banned blocked" on public.materials as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.hadiths;
create policy "banned blocked" on public.hadiths as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.quran_verses;
create policy "banned blocked" on public.quran_verses as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.youtube_links;
create policy "banned blocked" on public.youtube_links as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.direct_messages;
create policy "banned blocked" on public.direct_messages as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.chat_messages;
create policy "banned blocked" on public.chat_messages as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.chat_reactions;
create policy "banned blocked" on public.chat_reactions as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.private_notes;
create policy "banned blocked" on public.private_notes as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.study_subjects;
create policy "banned blocked" on public.study_subjects as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.study_grades;
create policy "banned blocked" on public.study_grades as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.study_plans;
create policy "banned blocked" on public.study_plans as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.study_quizzes;
create policy "banned blocked" on public.study_quizzes as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.study_sessions;
create policy "banned blocked" on public.study_sessions as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.ai_conversations;
create policy "banned blocked" on public.ai_conversations as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.ai_messages;
create policy "banned blocked" on public.ai_messages as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.support_tickets;
create policy "banned blocked" on public.support_tickets as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.activity;
create policy "banned blocked" on public.activity as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.profiles;
create policy "banned blocked" on public.profiles as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.exam_corrections;
create policy "banned blocked" on public.exam_corrections as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.exam_drills;
create policy "banned blocked" on public.exam_drills as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.plant_analyses;
create policy "banned blocked" on public.plant_analyses as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.video_progress;
create policy "banned blocked" on public.video_progress as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.quiz_attempts;
create policy "banned blocked" on public.quiz_attempts as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.book_questions;
create policy "banned blocked" on public.book_questions as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.book_events;
create policy "banned blocked" on public.book_events as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.user_roles;
create policy "banned blocked" on public.user_roles as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.user_presence;
create policy "banned blocked" on public.user_presence as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());

drop policy if exists "banned blocked" on public.admin_ai_messages;
create policy "banned blocked" on public.admin_ai_messages as restrictive for all to authenticated using (not public.is_banned()) with check (not public.is_banned());
