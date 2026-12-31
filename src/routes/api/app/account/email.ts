// إيميل الحساب: GET /api/app/account/email  |  DELETE /api/app/account/email
// GET → {"email":"o***@gmail.com","verified":true} أو {"email":null}
// DELETE → بيشيل الإيميل من الحساب (من غير كود، التطبيق بيأكد مع المستخدم بنفسه)
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS },
  });
}

export const Route = createFileRoute("/api/app/account/email")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),

      GET: async ({ request }: { request: Request }) => {
        const { userFromRequest } = await import("../chat.channels");
        const user = await userFromRequest(request);
        if (!user) return json({ error: "unauthorized" }, 401);
        const { maskEmail } = await import("@/lib/reset-code.server");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("notify_email, notify_email_verified_at")
          .eq("id", user.id)
          .maybeSingle();
        const email = String(profile?.notify_email || "").trim().toLowerCase();
        if (!email) return json({ email: null });
        return json({ email: maskEmail(email), verified: Boolean(profile?.notify_email_verified_at) });
      },

      DELETE: async ({ request }: { request: Request }) => {
        const { userFromRequest } = await import("../chat.channels");
        const user = await userFromRequest(request);
        if (!user) return json({ error: "unauthorized" }, 401);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin
          .from("profiles")
          .update({ notify_email: null, notify_email_verified_at: null })
          .eq("id", user.id);
        if (error) {
          console.error("account/email delete failed", error.message);
          return json({ error: "server_error" }, 500);
        }
        await supabaseAdmin
          .from("email_change_codes")
          .update({ used_at: new Date().toISOString() })
          .eq("user_id", user.id)
          .is("used_at", null);
        return json({ ok: true, email: null });
      },
    },
  },
});
