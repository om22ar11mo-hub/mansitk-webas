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
  note: string | null;
  pages: number | null;
  view_count: number;
  download_count: number;
  created_at: string;
};

const BOOK_FIELDS =
  "slug, title, subject, grade, section, term, material_type, note, pages, view_count, download_count, created_at, id";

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

export const listPublicBooks = createServerFn({ method: "GET" }).handler(async () => {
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
  return rows.map(toPublic);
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
