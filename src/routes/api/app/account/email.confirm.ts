// الخطوة ٢: POST /api/app/account/email/confirm  body: { email, code }
// 200 {ok:true,email} | 400 bad_code | 410 expired_code
// بيستبدل الإيميل القديم (المتحقق) بالجديد بعد التحقق بس.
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

export const Route = createFileRoute("/api/app/account/email/confirm")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),

      POST: async ({ request }: { request: Request }) => {
        try {
          const { userFromRequest } = await import("../chat.channels");
          const user = await userFromRequest(request);
          if (!user) return json({ error: "unauthorized" }, 401);

          let body: { email?: string; code?: string } = {};
          try {
            body = (await request.json()) as { email?: string; code?: string };
          } catch {
            return json({ error: "bad_code" }, 400);
          }

          const email = String(body.email ?? "").trim().toLowerCase();
          const code = String(body.code ?? "").replace(/\s+/g, "");
          if (!email || !/^\d{6}$/.test(code)) return json({ error: "bad_code" }, 400);

          const { hashCode, sameHash, CODE_MAX_ATTEMPTS } = await import("@/lib/reset-code.server");
          const { allowRequest, clientIp } = await import("@/lib/rate-limit.server");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

          const ipOk = await allowRequest(`email-change:confirm:ip:${clientIp(request)}`, 30, 3600);
          if (!ipOk) return json({ error: "bad_code" }, 400);

          const { data: row } = await supabaseAdmin
            .from("email_change_codes")
            .select("id, code_hash, expires_at, attempts, used_at")
            .eq("user_id", user.id)
            .eq("email", email)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (!row?.id || row.used_at) return json({ error: "bad_code" }, 400);
          if (new Date(row.expires_at as string).getTime() < Date.now()) {
            return json({ error: "expired_code" }, 410);
          }
          const attempts = Number(row.attempts ?? 0);
          if (attempts >= CODE_MAX_ATTEMPTS) return json({ error: "bad_code" }, 400);

          const expected = hashCode(user.id, `email:${email}`, code);
          if (!sameHash(expected, String(row.code_hash))) {
            const next = attempts + 1;
            await supabaseAdmin
              .from("email_change_codes")
              .update({
                attempts: next,
                used_at: next >= CODE_MAX_ATTEMPTS ? new Date().toISOString() : null,
              })
              .eq("id", row.id);
            return json({ error: "bad_code" }, 400);
          }

          await supabaseAdmin
            .from("email_change_codes")
            .update({ used_at: new Date().toISOString() })
            .eq("id", row.id);

          const { error: upError } = await supabaseAdmin
            .from("profiles")
            .update({ notify_email: email, notify_email_verified_at: new Date().toISOString() })
            .eq("id", user.id);
          if (upError) {
            console.error("account/email/confirm update failed", upError.message);
            return json({ error: "server_error" }, 500);
          }

          return json({ ok: true, email });
        } catch (e: any) {
          console.error("app account/email/confirm failed", e);
          return json({ error: "server_error" }, 500);
        }
      },
    },
  },
});
