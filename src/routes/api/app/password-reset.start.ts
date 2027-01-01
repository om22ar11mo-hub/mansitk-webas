// الخطوة ١ من استعادة كلمة السر في التطبيق: POST /api/app/password-reset/start
// body: { identifier }  (رقم موبايل أو إيميل)
// 200 {sent:true,email:masked} | 404 {error:"not_found"} | 409 {error:"no_verified_email"} | 429 {error:"rate_limited"}
// الكود ٦ أرقام، صلاحية ١٠ دقايق، إعادة إرسال بعد ٦٠ ثانية، والكود بيتخزن مشفّر.
import { createFileRoute } from "@tanstack/react-router";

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

export const Route = createFileRoute("/api/app/password-reset/start")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),

      POST: async ({ request }: { request: Request }) => {
        try {
          let body: { identifier?: string } = {};
          try {
            body = (await request.json()) as { identifier?: string };
          } catch {
            return json({ error: "bad_request" }, 400);
          }

          const {
            generateCode,
            hashCode,
            maskEmail,
            resolveResetAccount,
            identifierKey,
            CODE_TTL_MINUTES,
            CODE_RESEND_SECONDS,
            CODE_HOURLY_LIMIT,
          } = await import("@/lib/reset-code.server");
          const { allowRequest, clientIp } = await import("@/lib/rate-limit.server");
          const { sendEmail, emailShell, emailConfigured } = await import("@/lib/brevo.server");

          const identifier = identifierKey(String(body.identifier ?? ""));
          if (!identifier) return json({ error: "bad_request" }, 400);

          const account = await resolveResetAccount(identifier);
          if (account.kind === "not_found") return json({ error: "not_found" }, 404);
          if (account.kind === "no_verified_email") return json({ error: "no_verified_email" }, 409);

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

          // إعادة الإرسال بعد ٦٠ ثانية
          const { data: last } = await supabaseAdmin
            .from("password_reset_codes")
            .select("created_at")
            .eq("identifier", identifier)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (last?.created_at) {
            const ageMs = Date.now() - new Date(last.created_at as string).getTime();
            if (ageMs < CODE_RESEND_SECONDS * 1000) return json({ error: "rate_limited" }, 429);
          }

          // ٥ في الساعة للرقم/الإيميل، و٢٠ في الساعة للـIP
          const [byId, byIp] = await Promise.all([
            allowRequest(`pwreset:start:id:${identifier}`, CODE_HOURLY_LIMIT, 3600),
            allowRequest(`pwreset:start:ip:${clientIp(request)}`, 20, 3600),
          ]);
          if (!byId || !byIp) return json({ error: "rate_limited" }, 429);

          if (!emailConfigured()) {
            console.error("password-reset/start: BREVO_API_KEY مش متظبط");
            return json({ error: "email_unavailable" }, 503);
          }

          const code = generateCode();
          const codeHash = hashCode(account.account.userId, identifier, code);
          const expiresAt = new Date(Date.now() + CODE_TTL_MINUTES * 60 * 1000).toISOString();

          // أي كود قديم غير مستخدم لنفس الحساب يتلغي
          await supabaseAdmin
            .from("password_reset_codes")
            .update({ used_at: new Date().toISOString() })
            .eq("user_id", account.account.userId)
            .is("used_at", null);

          const { error: insertError } = await supabaseAdmin.from("password_reset_codes").insert({
            user_id: account.account.userId,
            identifier,
            email: account.account.email,
            code_hash: codeHash,
            expires_at: expiresAt,
            ip: clientIp(request),
          });
          if (insertError) {
            console.error("password-reset/start insert failed", insertError.message);
            return json({ error: "server_error" }, 500);
          }

          const sent = await sendEmail({
            to: account.account.email,
            toName: account.account.name || undefined,
            subject: `كود استعادة كلمة السر: ${code}`,
            html: emailShell(
              "كود استعادة كلمة السر",
              `<p>الكود بتاعك هو:</p>
               <p style="font-size:34px;letter-spacing:10px;font-weight:800;margin:14px 0;color:#fff">${code}</p>
               <p>الكود صالح ${CODE_TTL_MINUTES} دقايق وبيتستخدم مرة واحدة.</p>
               <p style="font-size:13px;color:#9fb2d4">لو مش إنت اللي طلبت الكود، اتجاهل الرسالة وكلمة السر مش هتتغير.</p>`,
            ),
            text: `كود استعادة كلمة السر في منصتك: ${code} — صالح ${CODE_TTL_MINUTES} دقايق.`,
          });
          if (!sent.ok) {
            console.error("password-reset/start send failed", sent);
            return json({ error: "email_unavailable" }, 503);
          }

          return json({ sent: true, email: maskEmail(account.account.email) });
        } catch (e: any) {
          console.error("app password-reset/start failed", e);
          return json({ error: "server_error" }, 500);
        }
      },
    },
  },
});
