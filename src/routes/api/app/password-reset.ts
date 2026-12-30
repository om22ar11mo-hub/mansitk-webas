// استعادة كلمة السر من التطبيق: POST /api/app/password-reset  { phone }
// نفس منطق الموقع:
// - الحساب اللي له إيميل حقيقي → بنبعت له لينك استعادة على الإيميل (mode: link)
// - الحساب اللي إيميله الداخلي s<phone>@ibda2.app → بنسجّل طلب للمشرفين (mode: admin_request)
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

const PHONE_RE = /^01\d{9}$/;
const INTERNAL_EMAIL = /^s\d{11}@ibda2\.app$/i;

export const Route = createFileRoute("/api/app/password-reset")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),

      POST: async ({ request }: { request: Request }) => {
        try {
          const SUPABASE_URL = process.env.SUPABASE_URL;
          const PUBLISHABLE = process.env.SUPABASE_PUBLISHABLE_KEY;
          if (!SUPABASE_URL || !PUBLISHABLE) return json({ error: "الإعدادات ناقصة" }, 500);

          let body: { phone?: string } = {};
          try {
            body = await request.json();
          } catch {
            return json({ error: "جسم الطلب لازم يكون JSON" }, 400);
          }

          const phone = String(body.phone ?? "").replace(/\s+/g, "");
          if (!PHONE_RE.test(phone)) return json({ error: "اكتب رقم موبايل صح (11 رقم يبدأ بـ 01)" }, 400);

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: profile } = await supabaseAdmin
            .from("profiles")
            .select("id, name")
            .eq("phone", phone)
            .limit(1)
            .maybeSingle();
          if (!profile?.id) return json({ error: "الرقم ده مش مسجل عندنا" }, 404);

          const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(profile.id);
          const email = authUser?.user?.email ?? "";

          // إيميل حقيقي؟ نبعت لينك
          if (email && !INTERNAL_EMAIL.test(email)) {
            const res = await fetch(`${SUPABASE_URL}/auth/v1/recover`, {
              method: "POST",
              headers: { "Content-Type": "application/json", apikey: PUBLISHABLE },
              body: JSON.stringify({ email }),
            });
            if (!res.ok) {
              return json({ error: "تعذّر إرسال لينك الاستعادة، جرّب تاني بعد شوية" }, 502);
            }
            const masked = email.replace(/^(.{2}).*(@.*)$/, "$1•••$2");
            return json({ mode: "link", email: masked });
          }

          // إيميل داخلي → طلب للمشرفين (نفس صفوف password_reset_requests)
          const { data: active } = await supabaseAdmin
            .from("password_reset_requests")
            .select("id")
            .eq("phone", phone)
            .in("status", ["pending", "open", "link_ready"] as unknown as string[])
            .limit(1)
            .maybeSingle();
          if (active?.id) return json({ mode: "admin_request", reused: true });

          const { error } = await supabaseAdmin.from("password_reset_requests").insert({
            name: profile.name ?? "",
            phone,
            email: null,
            note: "طلب من تطبيق الأندرويد",
            status: "pending",
          });
          if (error) return json({ error: error.message }, 500);
          return json({ mode: "admin_request" });
        } catch (e: any) {
          console.error("app password-reset failed", e);
          return json({ error: String(e?.message ?? e) }, 500);
        }
      },
    },
  },
});
