-- بحث عربي ذكي في المكتبة: عمود مطبّع (generated) + فهرس trigram + دالة بحث.
-- التطبيع في الداتابيز نفسها عشان البحث يبقى سريع، والواجهة بتستخدم نفس القواعد.
-- idempotent: ينفع يتنفذ أكتر من مرة.

create extension if not exists pg_trgm;

-- دالة التطبيع: أ/إ/آ/ٱ → ا، ى → ي، ئ → ي، ؤ → و، ة → ه، شيل التشكيل والتطويل والعلامات.
create or replace function public.ar_normalize(txt text)
returns text
language sql
immutable
parallel safe
as $$
  select btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(
                  lower(coalesce(txt, '')),
                  '[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]', '', 'g'
                ),
                '[أإآٱ]', 'ا', 'g'
              ),
              'ى', 'ي', 'g'
            ),
            'ئ', 'ي', 'g'
          ),
          'ؤ', 'و', 'g'
        ),
        'ة', 'ه', 'g'
      ),
      '[^[:alnum:]\u0600-\u06FF ]+', ' ', 'g'
    ),
    '\s+', ' ', 'g'
  );
$$;

-- عمود مطبّع على العنوان + المادة + الملاحظة (generated، بيتحدث لوحده)
alter table public.books
  add column if not exists search_norm text
  generated always as (
    public.ar_normalize(coalesce(title, '') || ' ' || coalesce(subject, '') || ' ' || coalesce(note, '') || ' ' || coalesce(material_type, ''))
  ) stored;

create index if not exists books_search_norm_trgm_idx
  on public.books using gin (search_norm gin_trgm_ops);

-- دالة بحث للواجهة: تطبّع الاستعلام وتختار الأقرب (تشابه + بادئة الكلمة).
create or replace function public.search_books(q text, max_rows int default 60)
returns setof public.books
language sql
stable
as $$
  with params as (
    select public.ar_normalize(q) as nq
  )
  select b.*
  from public.books b, params p
  where p.nq <> ''
    and (
      b.search_norm like '%' || p.nq || '%'
      or word_similarity(p.nq, b.search_norm) > 0.45
    )
  order by
    case when b.search_norm like p.nq || '%' then 0 else 1 end,
    word_similarity(p.nq, b.search_norm) desc,
    coalesce(b.view_count, 0) desc,
    coalesce(b.download_count, 0) desc
  limit greatest(1, least(coalesce(max_rows, 60), 200));
$$;

grant execute on function public.search_books(text, int) to authenticated;

notify pgrst, 'reload schema';
