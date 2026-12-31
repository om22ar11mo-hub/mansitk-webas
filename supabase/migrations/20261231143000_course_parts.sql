-- أجزاء الكورس: كل كورس ليه أجزاء (الكورس الأول، الكورس التاني…) وكل جزء فيه فيديوهات.
-- الملفات (materials) كانت أصلاً بتتربط بالفيديو عن طريق video_id، فمحتاجة تعديل بسيط بس.

create table if not exists public.course_parts (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_course_parts_course on public.course_parts(course_id, position);

-- الفيديو بيقعد جوه جزء (أو من غير جزء = في جذر الكورس)
alter table public.course_videos
  add column if not exists part_id uuid references public.course_parts(id) on delete set null;

create index if not exists idx_course_videos_part on public.course_videos(part_id, position);

alter table public.course_parts enable row level security;

drop policy if exists "course_parts public read" on public.course_parts;
create policy "course_parts public read" on public.course_parts for select using (true);

drop policy if exists "course_parts admin all" on public.course_parts;
create policy "course_parts admin all" on public.course_parts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "course_parts banned blocked" on public.course_parts;
create policy "course_parts banned blocked" on public.course_parts
  as restrictive to authenticated using (not public.is_banned()) with check (not public.is_banned());
