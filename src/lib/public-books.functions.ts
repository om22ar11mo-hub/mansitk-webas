// صفحات الكتب العامة: قراءة بيانات كتاب بالسلاج بدون تسجيل دخول،
// وقايمة بكل الكتب مع لينكاتها. بتستخدم مفتاح الخدمة على السيرفر فقط،
// وبترجّع حقول محددة (مفيش أي بيانات طلاب أو ملفات).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type PublicBook = {
  id: string;
  slug: string;
  title: string;
  subject: string;
  grade: string | null;
  section: string | null;
  term: string | null;
  material_type: string;
  book_type: string | null;
  subject_id: string | null;
  note: string | null;
  pages: number | null;
  view_count: number;
  download_count: number;
  created_at: string;
};

const BOOK_FIELDS =
  "slug, title, subject, grade, section, term, material_type, note, pages, view_count, download_count, created_at, id, book_type, subject_id";

function toPublic(row: any): PublicBook {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    subject: row.subject,
    grade: row.grade,
    section: row.section,
    term: row.term,
    material_type: row.material_type ?? "كتاب",
    book_type: row.book_type ?? null,
    subject_id: row.subject_id ?? null,
    note: row.note ?? null,
    pages: row.pages ?? null,
    view_count: row.view_count ?? 0,
    download_count: row.download_count ?? 0,
    created_at: row.created_at,
  };
}

export const getPublicBook = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().trim().min(1).max(64) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("books")
      .select(BOOK_FIELDS)
      .eq("slug", data.slug)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return null;

    // عدّ المشاهدات من غير ما نعطّل الصفحة لو فشل
    void supabaseAdmin
      .from("books")
      .update({ view_count: (row.view_count ?? 0) + 1 })
      .eq("id", (row as any).id)
      .then(
        () => undefined,
        () => undefined,
      );

    return toPublic(row);
  });

// كاش قصير في الذاكرة: قائمة الكتب بتتطلب في كل صفحة (الرئيسية، المكتبة، صفحات
// المواد والصفوف، السايت ماب) فمش منطقي نسأل الداتابيز كل مرة.
let booksCache: { at: number; rows: PublicBook[] } | null = null;
const BOOKS_CACHE_MS = 60_000;

export const listPublicBooks = createServerFn({ method: "GET" }).handler(async () => {
  if (booksCache && Date.now() - booksCache.at < BOOKS_CACHE_MS) return booksCache.rows;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const rows: any[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseAdmin
      .from("books")
      .select(BOOK_FIELDS)
      .order("view_count", { ascending: false })
      .order("created_at", { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  const mapped = rows.map(toPublic);
  booksCache = { at: Date.now(), rows: mapped };
  return mapped;
});


/**
 * لينك ملف الكتاب للطالب المسجّل بس. اللي مش مسجّل بياخد خطأ،
 * والواجهة بتحوّله على صفحة الدخول.
 */
export const getBookFileTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ slug: z.string().trim().min(1).max(64) }).parse(d))
  .handler(async ({ data }) => {
    const { createFileTicket } = await import("@/lib/file-ticket.server");
    const { t, exp } = createFileTicket(data.slug);
    return { url: `/api/book-file/${data.slug}?t=${t}&exp=${exp}` };
  });

/** لينك معاينة الزائر: ملف المعاينة المخزّن (٣ صفحات) بس — مش الملف الأصلي. */
export const getPreviewUrl = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().trim().min(1).max(64) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { presignR2Url } = await import("@/lib/r2.server");
    const { data: row } = await supabaseAdmin
      .from("books")
      .select("preview_url")
      .eq("slug", data.slug)
      .maybeSingle();
    const key = (row as { preview_url?: string | null } | null)?.preview_url;
    if (!key) return { url: null as string | null };
    const url = await presignR2Url(key, { method: "GET", expiresInSeconds: 120 });
    return { url };
  });

/** أقرب الكتب لنفس المادة — بتستخدمها صفحة الكتاب للروابط الداخلية. */
export const getRelatedBooks = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) =>
    z
      .object({
        slug: z.string().trim().min(1).max(64),
        limit: z.number().int().min(1).max(12).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: book } = await supabaseAdmin
      .from("books")
      .select("id, subject, grade")
      .eq("slug", data.slug)
      .maybeSingle();
    const b = book as { id: string; subject: string | null; grade: string | null } | null;
    if (!b?.subject) return [] as PublicBook[];
    const { data: rows } = await supabaseAdmin
      .from("books")
      .select(BOOK_FIELDS)
      .eq("subject", b.subject)
      .neq("id", b.id)
      .not("slug", "is", null)
      .order("view_count", { ascending: false })
      .limit(data.limit ?? 6);
    return ((rows ?? []) as any[]).map(toPublic);
  });

/** كتب مادة معيّنة — روابط داخلية من صفحات المدرسين. */
export const getBooksBySubject = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) =>
    z
      .object({
        subject: z.string().trim().min(1).max(80),
        limit: z.number().int().min(1).max(24).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin
      .from("books")
      .select(BOOK_FIELDS)
      .eq("subject", data.subject)
      .not("slug", "is", null)
      .order("view_count", { ascending: false })
      .limit(data.limit ?? 8);
    return ((rows ?? []) as any[]).map(toPublic);
  });
