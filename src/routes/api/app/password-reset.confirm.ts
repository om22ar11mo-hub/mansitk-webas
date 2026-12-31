// الخطوة ٢: POST /api/app/password-reset/confirm
// body: { identifier, code, password }
// 200 {ok:true} | 400 {error:"bad_code"} | 410 {error:"expired_code"} | 422 {error:"weak_password"}
// مفيش أي رد بيكشف وجود الحساب من عدمه هنا، ومفيش تغيير باسورد من غير كود صح.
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

export const Route = createFileRoute("/api/app/password-reset/confirm")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),

      POST: async ({ request }: { request: Request }) => {
        try {
          let body: { identifier?: string; code?: string; password?: string } = {};
          try {
            body = (await request.json()) as { identifier?: string; code?: string; password?: string };
          } catch {
            return json({ error: "bad_code" }, 400);
          }

          const password = String(body.password ?? "");
          if (password.length < 6 || password.length > 100) return json({ error: "weak_password" }, 422);

          const code = String(body.code ?? "").replace(/\s+/g, "");
          if (!/^\d{6}$/.test(code)) return json({ error: "bad_code" }, 400);

          const { hashCode, sameHash, resolveResetAccount, identifierKey, CODE_MAX_ATTEMPTS } = await import(
            "@/lib/reset-code.server"
          );
          const { allowRequest, clientIp } = await import("@/lib/rate-limit.server");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

          const identifier = identifierKey(String(body.identifier ?? ""));
          if (!identifier) return json({ error: "bad_code" }, 400);

          // حد للمحاولات من نفس الـIP عشان مفيش تخمين
          const ipOk = await allowRequest(`pwreset:confirm:ip:${clientIp(request)}`, 30, 3600);
          if (!ipOk) return json({ error: "bad_code" }, 400);

          const account = await resolveResetAccount(identifier);
          if (account.kind !== "ok") return json({ error: "bad_code" }, 400);

          const { data: row } = await supabaseAdmin
            .from("password_reset_codes")
            .select("id, code_hash, expires_at, attempts, used_at")
            .eq("identifier", identifier)
            .eq("user_id", account.account.userId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (!row?.id) return json({ error: "bad_code" }, 400);
          if (row.used_at) return json({ error: "bad_code" }, 400);
          if (new Date(row.expires_at as string).getTime() < Date.now()) {
            return json({ error: "expired_code" }, 410);
          }
          const attempts = Number(row.attempts ?? 0);
          if (attempts >= CODE_MAX_ATTEMPTS) return json({ error: "bad_code" }, 400);

          const expected = hashCode(account.account.userId, identifier, code);
          if (!sameHash(expected, String(row.code_hash))) {
            const next = attempts + 1;
            await supabaseAdmin
              .from("password_reset_codes")
              .update({
                attempts: next,
                used_at: next >= CODE_MAX_ATTEMPTS ? new Date().toISOString() : null,
              })
              .eq("id", row.id);
            return json({ error: "bad_code" }, 400);
          }

          // الكود صح → استخدمه مرة واحدة
          await supabaseAdmin
            .from("password_reset_codes")
            .update({ used_at: new Date().toISOString() })
            .eq("id", row.id);

          const { error: pwError } = await supabaseAdmin.auth.admin.updateUserById(account.account.userId, {
            password,
          });
          if (pwError) {
            console.error("password-reset/confirm update failed", pwError.message);
            return json({ error: "server_error" }, 500);
          }

          // باقي الأكواد غير المستخدمة تتلغي
          await supabaseAdmin
            .from("password_reset_codes")
            .update({ used_at: new Date().toISOString() })
            .eq("user_id", account.account.userId)
            .is("used_at", null);

          return json({ ok: true });
        } catch (e: any) {
          console.error("app password-reset/confirm failed", e);
          return json({ error: "server_error" }, 500);
        }
      },
    },
  },
});
