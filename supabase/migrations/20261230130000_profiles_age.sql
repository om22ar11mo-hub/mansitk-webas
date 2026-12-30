-- سن الطالب: بيتسأل مرة واحدة في بيانات البروفايل (إجباري مع الديانة والسنة والمسار)
alter table public.profiles add column if not exists age smallint;

-- صلاحيات العمود: profiles عندها grants على مستوى الأعمدة، فالعمود الجديد محتاج grant صريح
grant update (age) on public.profiles to authenticated;
