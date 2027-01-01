import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const schema = z.object({
  bookId: z.string().uuid(),
  eventType: z.enum(["view", "download"]),
  sessionId: z.string().trim().max(64).optional(),
});

/**
 * بيسجّل مشاهدة أو تحميل لكتاب/مراجعة باسم الطالب اللي داخل.
 * الكتابة بتحصل على السيرفر بمفتاح الخدمة، والمشاهدة المكررة في نفس الجلسة
 * بترجع duplicated بدل ما تتسجل تاني.
 */
export const recordBookEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("book_events").insert({
      user_id: context.userId,
      book_id: data.bookId,
      event_type: data.eventType,
      session_id: (data.sessionId ?? "").slice(0, 64),
    });
    if (error) {
      // 23505 = نفس المشاهدة في نفس الجلسة، مش خطأ
      if ((error as { code?: string }).code === "23505") return { ok: true, duplicated: true };
      return { ok: false, duplicated: false, error: error.message };
    }
    return { ok: true, duplicated: false };
  });

/** عدد الكتب اللي الطالب حمّلها (من أي جهاز) — بيستخدمها تنبيه «عندك كتب على جهاز تاني». */
export const myDownloadedBookCount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("book_events")
      .select("book_id")
      .eq("user_id", context.userId)
      .eq("event_type", "download")
      .limit(500);
    if (error) return { ok: false as const, count: 0 };
    return { ok: true as const, count: new Set((data ?? []).map((r) => r.book_id)).size };
  });

/** الكتب اللي الطالب حمّلها على جهاز تاني (مش على الجهاز ده) — بالأسماء عشان يعرضها ويختار. */
export const myDownloadedBooks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: events, error } = await supabaseAdmin
      .from("book_events")
      .select("book_id")
      .eq("user_id", context.userId)
      .eq("event_type", "download")
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) return { ok: false as const, books: [] };
    const ids = [...new Set((events ?? []).map((r) => r.book_id).filter(Boolean))] as string[];
    if (ids.length === 0) return { ok: true as const, books: [] };
    const { data: rows, error: bookErr } = await supabaseAdmin
      .from("books")
      .select("id, title, subject, file_url, pages")
      .in("id", ids.slice(0, 100));
    if (bookErr) return { ok: false as const, books: [] };
    return { ok: true as const, books: rows ?? [] };
  });
