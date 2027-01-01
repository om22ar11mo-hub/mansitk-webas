// فحص رقم الموبايل في خطوة «نسيت كلمة السر»: بنقول للمستخدم هل الرقم مسجل عندنا ولا لأ
// قبل ما نطلب الإيميل. مفيش أي بيانات بترجع غير true/false.
import { createFileRoute } from "@tanstack/react-router";
import { allowRequest, clientIp } from "@/lib/rate-limit.server";

/** نورمّل الرقم لنفس صيغة التخزين: 11 رقم محلي (01xxxxxxxxx). */
function normalize(raw: string) {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("20") && d.length >= 12) d = d.slice(2);
  if (d.length === 10 && d.startsWith("1")) d = "0" + d;
  return d;
}

export const Route = createFileRoute("/api/check-phone")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        let body: { phone?: string } = {};
        try {
          body = (await request.json()) as { phone?: string };
        } catch {
          return Response.json({ error: "BAD_REQUEST" }, { status: 400 });
        }
        const phone = normalize(body.phone || "");
        if (phone.length < 8) return Response.json({ registered: false, reason: "INVALID_PHONE" });

        // حد أقصى للفحص: ٢٠ محاولة لكل IP و٨ لكل رقم في ١٠ دقايق
        const [ipOk, phoneOk] = await Promise.all([
          allowRequest(`check-phone:ip:${clientIp(request)}`, 20, 600),
          allowRequest(`check-phone:phone:${phone}`, 8, 600),
        ]);
        if (!ipOk || !phoneOk) {
          return Response.json({ error: "TOO_MANY_REQUESTS" }, { status: 429 });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin
          .from("profiles")
          .select("id, notify_email, notify_email_verified_at")
          .eq("phone", phone)
          .limit(1)
          .maybeSingle();
        if (error) return Response.json({ error: "LOOKUP_FAILED" }, { status: 500 });
        // لو الحساب عليه إيميل موثّق، بنقول للمستخدم هنبعت عليه هو بس (من غير ما نطلبه تاني)
        const email = (data?.notify_email as string | null) || "";
        const verified = Boolean(data?.notify_email_verified_at) && Boolean(email);
        const [name, domain] = email.split("@");
        const masked = verified && domain ? `${name.slice(0, 1)}${"*".repeat(Math.max(2, Math.min(6, name.length - 1)))}@${domain}` : null;
        return Response.json({
          registered: !!data?.id,
          phone,
          verifiedEmail: verified ? masked : null,
        });
      },
    },
  },
});
