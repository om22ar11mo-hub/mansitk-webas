// إشعار جماعي عند نزول إعلان أو كتاب جديد. بيتنادى من لوحة الإدارة بعد الحفظ.
// محمي: لازم جلسة + دور admin.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/push/notify")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        try {
          const SUPABASE_URL = process.env.SUPABASE_URL;
          const KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
          const token = (request.headers.get("authorization") || "").replace("Bearer ", "").trim();
          if (!SUPABASE_URL || !KEY || !token) return json({ error: "غير مصرح" }, 401);
          // توكن مش JWT أصلاً → غير مصرح مش خطأ سيرفر
          if (token.split(".").length !== 3) return json({ error: "غير مصرح" }, 401);

          const supabase = createClient(SUPABASE_URL, KEY, {
            global: { headers: { Authorization: `Bearer ${token}` } },
            auth: { persistSession: false, autoRefreshToken: false },
          });
          let userId: string | null = null;
          try {
            const { data: claims } = await supabase.auth.getClaims(token);
            userId = (claims?.claims as { sub?: string } | undefined)?.sub ?? null;
          } catch {
            userId = null;
          }
          if (!userId) return json({ error: "غير مصرح" }, 401);

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: role } = await supabaseAdmin
            .from("user_roles")
            .select("role")
            .eq("user_id", userId)
            .eq("role", "admin")
            .maybeSingle();
          if (!role) return json({ error: "مش مصرح" }, 403);

          let body: { title?: string; body?: string; kind?: string; url?: string } = {};
          try {
            body = await request.json();
          } catch {
            return json({ error: "جسم الطلب لازم يكون JSON" }, 400);
          }
          const title = String(body.title ?? "").trim().slice(0, 120);
          const text = String(body.body ?? "").trim().slice(0, 400);
          if (!title) return json({ error: "العنوان مطلوب" }, 400);

          const { sendPush } = await import("@/lib/push.server");
          const result = await sendPush(null, title, text, {
            kind: body.kind ?? "general",
            url: body.url ?? "/",
          });
          return json({ ok: true, ...result });
        } catch (e: any) {
          console.error("push notify failed", e);
          return json({ error: String(e?.message ?? e) }, 500);
        }
      },
    },
  },
});
