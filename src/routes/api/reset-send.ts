// إرسال لينك استرجاع الباسورد أوتوماتيك — بس للحسابات اللي إيميلها موثّق
// من جوه الحساب. أي حساب مالوش إيميل موثّق بيروح لصندوق الإدارة زي الأول.
import { createFileRoute } from "@tanstack/react-router";
import { emailConfigured, sendEmail, emailShell } from "@/lib/brevo.server";
import { phoneToEmail } from "@/lib/consts";
import { allowRequest, clientIp } from "@/lib/rate-limit.server";

const SITE = "https://www.mansitk.workers.dev";

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function normalizePhone(raw: string) {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("20") && d.length >= 12) d = d.slice(2);
  if (d.length === 10 && d.startsWith("1")) d = "0" + d;
  return d;
}

export function maskEmail(email: string) {
  const [name, domain] = email.split("@");
  if (!domain) return email;
  const head = name.slice(0, 1);
  return `${head}${"*".repeat(Math.max(2, Math.min(6, name.length - 1)))}@${domain}`;
}

export const Route = createFileRoute("/api/reset-send")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        let body: { phone?: string; email?: string } = {};
        try {
          body = (await request.json()) as { phone?: string; email?: string };
        } catch {
          return json({ error: "طلب غير صالح" }, 400);
        }
        const phone = normalizePhone(body.phone || "");
        if (phone.length < 8) return json({ error: "رقم غير صالح" }, 400);

        // حد أقصى للإرسال: ١٠ لكل IP و٣ لكل رقم في ١٥ دقيقة
        const [ipOk, phoneOk] = await Promise.all([
          allowRequest(`reset-send:ip:${clientIp(request)}`, 10, 900),
          allowRequest(`reset-send:phone:${phone}`, 3, 900),
        ]);
        if (!ipOk || !phoneOk) {
          return json({ error: "TOO_MANY_REQUESTS" }, 429);
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("id, name, notify_email, notify_email_verified_at")
          .eq("phone", phone)
          .limit(1)
          .maybeSingle();
        if (!profile?.id) return json({ error: "PHONE_NOT_REGISTERED" }, 404);

        // الإيميل اللي الطالب كتبه لازم يطابق إيميل الحساب بالظبط
        const typed = String(body.email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(typed)) {
          return json({ error: "EMAIL_INVALID", message: "اكتب إيميل صح" }, 400);
        }
        const { resolveAccountEmail } = await import("@/lib/password-reset.functions");
        const accountEmail = (await resolveAccountEmail(phone)).trim().toLowerCase();
        if (!accountEmail || typed !== accountEmail) {
          return json({ error: "EMAIL_MISMATCH", message: "الإيميل مش مطابق لإيميل الحساب" }, 400);
        }
        if (!emailConfigured()) {
          return json({ sent: false, reason: "EMAIL_NOT_CONFIGURED" });
        }

        // لينك استرجاع للحساب نفسه (الإيميل الداخلي)، وبيتبعت على الإيميل الموثّق
        const { data: gen, error: genErr } = await supabaseAdmin.auth.admin.generateLink({
          type: "recovery",
          email: accountEmail,
          options: { redirectTo: `${SITE}/reset-password` },
        });
        const hashed = gen?.properties?.hashed_token;
        if (genErr || !hashed) return json({ sent: false, reason: "LINK_FAILED" });

        const link = `${SITE}/reset-password?token_hash=${hashed}&type=recovery`;
        const sent = await sendEmail({
          to: accountEmail,
          toName: (profile.name as string | null) || undefined,
          subject: "لينك تغيير كلمة السر في منصتك",
          html: emailShell(
            "تغيير كلمة السر",
            `<p>وصلنا طلب إنك تغيّر كلمة السر. دوس على الزرار ده:</p>
             <p style="margin:18px 0"><a href="${link}" style="background:#1d4ed8;color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;font-weight:800;display:inline-block">غيّر كلمة السر</a></p>
             <p style="font-size:13px;color:#9fb2d4">اللينك صالح لفترة محدودة — استخدمه على طول. لو مش إنت اللي طلبت، اتجاهل الرسالة وكلمة السر مش هتتغير.</p>`,
          ),
          text: `لينك تغيير كلمة السر في منصتك (استخدمه على طول): ${link}`,
        });
        if (!sent.ok) return json({ sent: false, reason: "SEND_FAILED" }, 502);

        await supabaseAdmin.from("password_reset_requests").insert({
          name: (profile.name as string | null) || "طالب",
          phone,
          email: accountEmail,
          notify_email: accountEmail,
          status: "sent",
          recovery_link: link,
          link_created_at: new Date().toISOString(),
        });

        return json({ sent: true, masked: maskEmail(accountEmail) });
      },
    },
  },
});
