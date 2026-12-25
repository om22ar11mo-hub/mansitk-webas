-- شاشة الأدمن لاعتماد إشارات الكلمات: سبب الرفض + شرط ٣ تسجيلات مختلفة قبل الاعتماد.
-- idempotent: كل الأوامر بتتحمل التنفيذ أكتر من مرة.

alter table public.sign_prototypes
  add column if not exists rejection_reason text;

-- الاعتماد اليدوي (أو أي اعتماد) لازم يكون عند كلمة عليها ٣ مسجلين مختلفين على الأقل.
-- الموافقة التلقائية الموجودة أصلاً بتحصل عند ٣ مستخدمين، فالشرط ده بيأكد نفس القاعدة
-- على الاعتماد اليدوي من الأدمن.
create or replace function public.sign_prototypes_require_three()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  voters integer;
begin
  if new.status = 'approved' and coalesce(old.status, '') <> 'approved' then
    select count(distinct created_by) into voters
    from public.sign_prototypes
    where lower(btrim(word)) = lower(btrim(new.word))
      and status <> 'rejected';

    if voters < 3 then
      raise exception 'محتاج ٣ تسجيلات مختلفة على الأقل قبل الاعتماد (فيه %)', voters
        using errcode = 'check_violation';
    end if;

    new.approved_at := coalesce(new.approved_at, now());
  end if;

  if new.status = 'approved' then
    new.approved_at := coalesce(new.approved_at, now());
  end if;

  return new;
end;
$$;

drop trigger if exists sign_prototypes_require_three_trg on public.sign_prototypes;
create trigger sign_prototypes_require_three_trg
  before update of status on public.sign_prototypes
  for each row execute function public.sign_prototypes_require_three();

-- الاعتماد بقى بيد الأدمن بس (قرار عمر): بنوقف الموافقة التلقائية عند ٣ مستخدمين.
-- الكلمة بتفضل pending لحد ما الأدمن يعتمدها، والشرط فوق بيمنع الاعتماد قبل ٣ تسجيلات.
drop trigger if exists sign_prototypes_autoapprove_trg on public.sign_prototypes;
