-- فلو «نسيت كلمة السر» الجديد: بنحفظ الإيميل اللي المستخدم كتبه عشان اللينك يتبعت عليه،
-- من غير ما نلمس عمود email اللي بيتولّد منه لينك الاستعادة نفسه.
alter table public.password_reset_requests
  add column if not exists notify_email text;
