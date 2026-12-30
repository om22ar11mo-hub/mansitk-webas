// تسجيل حساب طالب جديد من التطبيق: POST /api/app/signup
// Body: { name, phone, grade, track, password }
// نفس منطق الموقع: الإيميل الداخلي s<phone>@ibda2.app والحساب متأكَّد على طول،
// وبعد الإنشاء بنسجّل دخول ونرجّع جلسة جاهزة للتطبيق.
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

export const Route = createFileRoute("/api/app/signup")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),

      POST: async ({ request }: { request: Request }) => {
        try {
          const SUPABASE_URL = process.env.SUPABASE_URL;
          const PUBLISHABLE = process.env.SUPABASE_PUBLISHABLE_KEY;
          if (!SUPABASE_URL || !PUBLISHABLE) return json({ error: "الإعدادات ناقصة" }, 500);

          let body: { name?: string; phone?: string; grade?: string; track?: string; password?: string } = {};
          try {
            body = await request.json();
          } catch {
            return json({ error: "جسم الطلب لازم يكون JSON" }, 400);
          }

          const name = String(body.name ?? "").trim().slice(0, 100);
          const phone = String(body.phone ?? "").replace(/\s+/g, "");
          const grade = String(body.grade ?? "").trim().slice(0, 40);
          const track = String(body.track ?? "").trim().slice(0, 60);
          const password = String(body.password ?? "");

          if (!name) return json({ error: "اكتب اسمك" }, 400);
          if (!PHONE_RE.test(phone)) return json({ error: "اكتب رقم موبايل صح (11 رقم يبدأ بـ 01)" }, 400);
          if (!grade) return json({ error: "اختر الصف" }, 400);
          if (password.length < 6) return json({ error: "كلمة السر لازم 6 حروف على الأقل" }, 400);

          const email = `s${phone}@ibda2.app`;
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

          const { data: existing } = await supabaseAdmin
            .from("profiles")
            .select("id")
            .eq("phone", phone)
            .maybeSingle();
          if (existing?.id) return json({ error: "الرقم ده متسجل قبل كده — سجّل دخول بدل ما تعمل حساب جديد" }, 409);

          const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { name, phone, grade, track },
          });
          if (error || !created?.user) {
            const m = error?.message ?? "تعذّر إنشاء الحساب";
            if (/already|exists|registered/i.test(m)) {
              return json({ error: "الرقم ده متسجل قبل كده — سجّل دخول بدل ما تعمل حساب جديد" }, 409);
            }
            return json({ error: m }, 400);
          }

          // البروفايل بيتعمل تلقائيًا بالترigger؛ بنكمّل باقي البيانات لو ناقصة
          await supabaseAdmin
            .from("profiles")
            .update({ name, phone, grade, track })
            .eq("id", created.user.id);

          // جلسة جاهزة للتطبيق
          const tokRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method: "POST",
            headers: { "Content-Type": "application/json", apikey: PUBLISHABLE },
            body: JSON.stringify({ email, password }),
          });
          const tok = (await tokRes.json()) as {
            access_token?: string;
            refresh_token?: string;
            expires_in?: number;
            user?: unknown;
            error_description?: string;
            msg?: string;
          };
          if (!tokRes.ok || !tok.access_token) {
            return json(
              {
                ok: true,
                userId: created.user.id,
                session: null,
                warning: "الحساب اتعمل — سجّل دخول بنفس الرقم والباسورد",
              },
              201,
            );
          }

          return json(
            {
              ok: true,
              userId: created.user.id,
              session: {
                access_token: tok.access_token,
                refresh_token: tok.refresh_token,
                expires_in: tok.expires_in,
              },
            },
            201,
          );
        } catch (e: any) {
          console.error("app signup failed", e);
          return json({ error: String(e?.message ?? e) }, 500);
        }
      },
    },
  },
});
