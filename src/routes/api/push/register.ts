// تسجيل توكن الإشعارات للتطبيق: POST /api/push/register  { token, platform? }
// لازم توكن جلسة الطالب — التوكن بيتسجل على حسابه هو بس.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS },
  });
}

export const Route = createFileRoute("/api/push/register")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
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
            const { data: claims, error: claimErr } = await supabase.auth.getClaims(token);
            userId = (claims?.claims as { sub?: string } | undefined)?.sub ?? null;
            if (claimErr) userId = null;
          } catch {
            userId = null; // توكن مش صالح أصلاً
          }
          if (!userId) return json({ error: "غير مصرح" }, 401);

          let body: { token?: string; platform?: string } = {};
          try {
            body = await request.json();
          } catch {
            return json({ error: "جسم الطلب لازم يكون JSON" }, 400);
          }
          const pushToken = String(body.token ?? "").trim().slice(0, 200);
          if (!pushToken || pushToken.length < 20) return json({ error: "token غير صالح" }, 400);
          const platform = body.platform === "ios" ? "ios" : "android";

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { error } = await supabaseAdmin.from("push_tokens").upsert(
            { token: pushToken, user_id: userId, platform, updated_at: new Date().toISOString() },
            { onConflict: "token" },
          );
          if (error) return json({ error: error.message }, 500);
          return json({ ok: true, platform });
        } catch (e: any) {
          console.error("push register failed", e);
          return json({ error: String(e?.message ?? e) }, 500);
        }
      },
    },
  },
});
