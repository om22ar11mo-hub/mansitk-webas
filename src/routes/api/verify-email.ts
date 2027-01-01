// توثيق إيميل الاستعادة بكود ٦ أرقام: بنبعته من Brevo على الإيميل اللي الطالب
// كتبه، وبنخزّنه على حسابه كـ«موثّق» بعد ما يدخل الكود صح.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { emailConfigured, sendEmail, emailShell } from "@/lib/brevo.server";

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function authUser(request: Request) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!url || !key || !token) return null;
  const supabase = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}

export const Route = createFileRoute("/api/verify-email")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const user = await authUser(request);
        if (!user) return json({ error: "غير مصرح" }, 401);
        if (!emailConfigured()) return json({ error: "الإرسال مش متاح دلوقتي" }, 503);

        let body: { action?: string; email?: string; code?: string } = {};
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return json({ error: "طلب غير صالح" }, 400);
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        if (body.action === "confirm") {
          const code = String(body.code || "").replace(/\D/g, "").slice(0, 6);
          if (code.length !== 6) return json({ error: "الكود ٦ أرقام" }, 400);
          const { data: row } = await supabaseAdmin
            .from("email_verifications")
            .select("id, email, code, expires_at, attempts, used_at")
            .eq("user_id", user.id)
            .is("used_at", null)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (!row) return json({ error: "مفيش كود شغال — اطلب كود جديد" }, 400);
          if (new Date(row.expires_at as string).getTime() < Date.now()) {
            return json({ error: "الكود انتهى — اطلب كود جديد" }, 400);
          }
          if ((row.attempts as number) >= 6) return json({ error: "محاولات كتير — اطلب كود جديد" }, 429);
          if (String(row.code) !== code) {
            await supabaseAdmin
              .from("email_verifications")
              .update({ attempts: ((row.attempts as number) ?? 0) + 1 })
              .eq("id", row.id);
            return json({ error: "الكود مش صح" }, 400);
          }
          await supabaseAdmin
            .from("email_verifications")
            .update({ used_at: new Date().toISOString() })
            .eq("id", row.id);
          await supabaseAdmin
            .from("profiles")
            .update({
              notify_email: row.email,
              notify_email_verified_at: new Date().toISOString(),
            })
            .eq("id", user.id);
          return json({ ok: true, email: row.email });
        }

        // action = start: نبعت كود جديد
        const email = String(body.email || "").trim().toLowerCase();
        if (!EMAIL_RE.test(email)) return json({ error: "اكتب إيميل صح" }, 400);

        // لو نفس الإيميل متوثّق خلاص، مفيش كود جديد — التأكيد بيتطلب
        // بس لما الإيميل يتغيّر.
        const { data: prof } = await supabaseAdmin
          .from("profiles")
          .select("notify_email, notify_email_verified_at")
          .eq("id", user.id)
          .maybeSingle();
        if (
          prof?.notify_email_verified_at &&
          String(prof.notify_email ?? "").toLowerCase() === email
        ) {
          return json({ ok: true, already: true });
        }

        // حد أقصى ٣ أكواد في الساعة
        const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
        const { count } = await supabaseAdmin
          .from("email_verifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .gte("created_at", hourAgo);
        if ((count ?? 0) >= 3) return json({ error: "بعتنا أكواد كتير — استنى شوية وجرب تاني" }, 429);

        const code = String(Math.floor(100000 + Math.random() * 900000));
        const { error } = await supabaseAdmin.from("email_verifications").insert({
          user_id: user.id,
          email,
          code,
          expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        });
        if (error) return json({ error: "تعذّر توليد الكود" }, 500);

        const sent = await sendEmail({
          to: email,
          subject: "كود توثيق إيميلك في منصتك",
          html: emailShell(
            "كود توثيق الإيميل",
            `<p>كودك هو:</p>
             <p style="font-size:30px;font-weight:900;letter-spacing:8px;color:#60a5fa;margin:14px 0">${code}</p>
             <p>الكود صالح ١٠ دقايق. لو مش إنت اللي طلبت الكود، اتجاهل الرسالة.</p>`,
          ),
          text: `كود توثيق إيميلك في منصتك: ${code} (صالح 10 دقايق)`,
        });
        if (!sent.ok) return json({ error: "تعذّر إرسال الكود", detail: sent.error }, 502);
        return json({ ok: true });
      },
    },
  },
});
