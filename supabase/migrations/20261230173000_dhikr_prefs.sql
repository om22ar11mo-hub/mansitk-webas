-- تفضيلات التذكير بالذكر: بتظهر للطالب المسلم بس، ويقدر يقفلها.
alter table public.profiles add column if not exists dhikr_enabled boolean not null default true;
grant update (dhikr_enabled) on public.profiles to authenticated;
