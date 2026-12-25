// فحص رقم الموبايل في خطوة «نسيت كلمة السر»: بنقول للمستخدم هل الرقم مسجل عندنا ولا لأ
// قبل ما نطلب الإيميل. مفيش أي بيانات بترجع غير true/false.
import { createFileRoute } from "@tanstack/react-router";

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
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .eq("phone", phone)
          .limit(1)
          .maybeSingle();
        if (error) return Response.json({ error: "LOOKUP_FAILED" }, { status: 500 });
        return Response.json({ registered: !!data?.id, phone });
      },
    },
  },
});
