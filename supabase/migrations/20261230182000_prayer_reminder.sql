-- تذكير الصلاة: بيتفعّل/يتقفل من حساب الطالب المسلم.
alter table public.profiles add column if not exists prayer_reminder boolean not null default false;
grant update (prayer_reminder) on public.profiles to authenticated;
