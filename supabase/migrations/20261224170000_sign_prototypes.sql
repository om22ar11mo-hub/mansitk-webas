-- بصمات إشارات الكلمات اللي المستخدمين بيضيفوها بنفسهم.
-- كل صف = تسلسل واحد (٢٤ فريم × ٤٢ بُعد) لكلمة عربية.
-- الظهور: صاحب الصف بيشوف اللي ضافه، والكلمة بتظهر للكل لما تبقى status = 'approved'
--        (٣ مستخدمين مختلفين على نفس الكلمة، أو موافقة أدمن يدوية).
-- idempotent: كل الأوامر بتتحمل التنفيذ أكتر من مرة.

create table if not exists public.sign_prototypes (
  id uuid primary key default gen_random_uuid(),
  word text not null check (char_length(btrim(word)) between 1 and 40),
  sequence jsonb not null,
  frames integer not null default 24 check (frames between 8 and 60),
  dim integer not null default 42 check (dim = 42),
  created_by uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  approved_by uuid references auth.users (id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sign_prototypes_word_idx
  on public.sign_prototypes (lower(btrim(word)), status);

create index if not exists sign_prototypes_created_by_idx
  on public.sign_prototypes (created_by, created_at desc);

alter table public.sign_prototypes enable row level security;

grant select, insert, update, delete on public.sign_prototypes to authenticated;

-- قراءة: صاحب الصف، أو أي كلمة معتمدة، أو الأدمن
drop policy if exists "sign prototypes read" on public.sign_prototypes;
create policy "sign prototypes read" on public.sign_prototypes
  for select to authenticated
  using (created_by = auth.uid() or status = 'approved' or public.is_admin());

-- إضافة: المسجل بس، وبنفسه
drop policy if exists "sign prototypes insert" on public.sign_prototypes;
create policy "sign prototypes insert" on public.sign_prototypes
  for insert to authenticated
  with check (created_by = auth.uid());

-- تعديل/حذف: صاحب الصف أو الأدمن
drop policy if exists "sign prototypes update" on public.sign_prototypes;
create policy "sign prototypes update" on public.sign_prototypes
  for update to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());

drop policy if exists "sign prototypes delete" on public.sign_prototypes;
create policy "sign prototypes delete" on public.sign_prototypes
  for delete to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- الموافقة التلقائية: ٣ مستخدمين مختلفين على نفس الكلمة → الكلمة تظهر للكل.
-- security definer لأن التحديث بيمس صفوف مستخدمين تانيين.
create or replace function public.sign_prototypes_autoapprove()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  voters integer;
begin
  select count(distinct created_by) into voters
  from public.sign_prototypes
  where lower(btrim(word)) = lower(btrim(new.word))
    and status <> 'rejected';

  if voters >= 3 then
    update public.sign_prototypes
       set status = 'approved',
           approved_at = coalesce(approved_at, now()),
           updated_at = now()
     where lower(btrim(word)) = lower(btrim(new.word))
       and status = 'pending';
  end if;

  return new;
end;
$$;

drop trigger if exists sign_prototypes_autoapprove_trg on public.sign_prototypes;
create trigger sign_prototypes_autoapprove_trg
  after insert on public.sign_prototypes
  for each row execute function public.sign_prototypes_autoapprove();

-- ملاحظة: الموافقة اليدوية من الأدمن = update على status/approved_by/approved_at،
-- ومسموحة له بالـpolicy فوق.
