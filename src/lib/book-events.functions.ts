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
