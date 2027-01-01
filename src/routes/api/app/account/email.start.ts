// إضافة/تغيير إيميل الطالب من التطبيق — الخطوة ١: POST /api/app/account/email/start
// body: { email }  + Authorization: Bearer <access_token>
// 200 {sent:true} | 409 email_taken | 422 bad_email | 429 rate_limited | 503 email_unavailable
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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const Route = createFileRoute("/api/app/account/email/start")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),

      POST: async ({ request }: { request: Request }) => {
        try {
          const { userFromRequest } = await import("../chat.channels");
          const user = await userFromRequest(request);
          if (!user) return json({ error: "unauthorized" }, 401);

          let body: { email?: string } = {};
          try {
            body = (await request.json()) as { email?: string };
          } catch {
            return json({ error: "bad_email" }, 422);
          }

          const email = String(body.email ?? "").trim().toLowerCase();
          if (!EMAIL_RE.test(email) || email.length > 120) return json({ error: "bad_email" }, 422);

          const { generateCode, hashCode, CODE_TTL_MINUTES, CODE_RESEND_SECONDS, CODE_HOURLY_LIMIT } =
            await import("@/lib/reset-code.server");
          const { allowRequest, clientIp } = await import("@/lib/rate-limit.server");
          const { sendEmail, emailShell, emailConfigured } = await import("@/lib/brevo.server");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

          const { data: taken } = await supabaseAdmin.rpc("email_in_use", { _email: email, _user_id: user.id });
          if (taken === true) return json({ error: "email_taken" }, 409);

          const { data: last } = await supabaseAdmin
            .from("email_change_codes")
            .select("created_at")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (last?.created_at) {
            const ageMs = Date.now() - new Date(last.created_at as string).getTime();
            if (ageMs < CODE_RESEND_SECONDS * 1000) return json({ error: "rate_limited" }, 429);
          }

          const [byUser, byEmail, byIp] = await Promise.all([
            allowRequest(`email-change:id:${user.id}`, CODE_HOURLY_LIMIT, 3600),
            allowRequest(`email-change:addr:${email}`, CODE_HOURLY_LIMIT, 3600),
            allowRequest(`email-change:ip:${clientIp(request)}`, 20, 3600),
          ]);
          if (!byUser || !byEmail || !byIp) return json({ error: "rate_limited" }, 429);

          if (!emailConfigured()) {
            console.error("account/email/start: BREVO_API_KEY مش متظبط");
            return json({ error: "email_unavailable" }, 503);
          }

          const code = generateCode();
          const codeHash = hashCode(user.id, `email:${email}`, code);

          await supabaseAdmin
            .from("email_change_codes")
            .update({ used_at: new Date().toISOString() })
            .eq("user_id", user.id)
            .is("used_at", null);

          const { error: insertError } = await supabaseAdmin.from("email_change_codes").insert({
            user_id: user.id,
            email,
            code_hash: codeHash,
            expires_at: new Date(Date.now() + CODE_TTL_MINUTES * 60 * 1000).toISOString(),
            ip: clientIp(request),
          });
          if (insertError) {
            console.error("account/email/start insert failed", insertError.message);
            return json({ error: "server_error" }, 500);
          }

          const sent = await sendEmail({
            to: email,
            subject: `كود تأكيد الإيميل: ${code}`,
            html: emailShell(
              "تأكيد الإيميل في منصتك",
              `<p>الكود بتاعك هو:</p>
               <p style="font-size:34px;letter-spacing:10px;font-weight:800;margin:14px 0;color:#fff">${code}</p>
               <p>الكود صالح ${CODE_TTL_MINUTES} دقايق وبيتستخدم مرة واحدة.</p>
               <p style="font-size:13px;color:#9fb2d4">لو مش إنت اللي طلبت، اتجاهل الرسالة وإيميل حسابك مش هيتغير.</p>`,
            ),
            text: `كود تأكيد الإيميل في منصتك: ${code} — صالح ${CODE_TTL_MINUTES} دقايق.`,
          });
          if (!sent.ok) {
            console.error("account/email/start send failed", sent);
            return json({ error: "email_unavailable" }, 503);
          }

          return json({ sent: true });
        } catch (e: any) {
          console.error("app account/email/start failed", e);
          return json({ error: "server_error" }, 500);
        }
      },
    },
  },
});
