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
    const { data: role } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const count = async (isGuest: boolean, since?: string) => {
      let q = supabaseAdmin
        .from("page_views")
        .select("id", { count: "exact", head: true })
        .eq("is_guest", isGuest);
      if (since) q = q.gte("created_at", since);
      const { count: n } = await q;
      return n ?? 0;
    };

    const since = startOfDay.toISOString();
    const [guestsAll, guestsToday, usersAll, usersToday] = await Promise.all([
      count(true),
      count(true, since),
      count(false),
      count(false, since),
    ]);
    return { guestsAll, guestsToday, usersAll, usersToday };
  });
