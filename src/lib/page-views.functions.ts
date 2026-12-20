import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** يسجّل زيارة صفحة عامة (من غير IP ولا أي بيانات شخصية). */
export const recordPageView = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ path: z.string().max(200), isGuest: z.boolean() }).parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("page_views")
      .insert({ path: data.path.slice(0, 200), is_guest: data.isGuest })
      .then(() => undefined, () => undefined);
    return { ok: true as const };
  });

/** أرقام العدّادات للأدمن: زوار مجهولين + مسجلين، إجمالي والنهارده. */
export const pageViewStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try {
      const { data: role } = await supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", context.userId)
        .eq("role", "admin")
        .maybeSingle();
      if (!role) return { ok: false as const, error: "forbidden", guestsAll: 0, guestsToday: 0, usersAll: 0, usersToday: 0 };

      // "النهارده" بتوقيت القاهرة مش UTC
      const cairoDay = (d: Date | string) =>
        new Intl.DateTimeFormat("en-CA", {
          timeZone: "Africa/Cairo",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(d));
      const today = cairoDay(new Date());

      const rows = async (isGuest: boolean) => {
        const { data, error } = await supabaseAdmin
          .from("page_views")
          .select("created_at")
          .eq("is_guest", isGuest)
          .order("created_at", { ascending: false })
          .limit(20000);
        if (error) return { all: 0, today: 0, error: error.message };
        const list = data ?? [];
        return { all: list.length, today: list.filter((r) => cairoDay(r.created_at) === today).length, error: "" };
      };

      const [g, u] = await Promise.all([rows(true), rows(false)]);
      return {
        ok: true as const,
        error: g.error || u.error || "",
        guestsAll: g.all,
        guestsToday: g.today,
        usersAll: u.all,
        usersToday: u.today,
      };
    } catch (e) {
      return {
        ok: false as const,
        error: e instanceof Error ? e.message : "unknown",
        guestsAll: 0,
        guestsToday: 0,
        usersAll: 0,
        usersToday: 0,
      };
    }
  });
