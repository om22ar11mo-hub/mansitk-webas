// مسار احتياطي للتسجيل: لو التسجيل العادي فشل (مثلاً حد الإيميلات في Supabase
// رجّع 429)، بنعمل الحساب من الـAdmin API بمفتاح الخدمة — من غير أي إيميل تأكيد.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const schema = z.object({
  phone: z.string().trim().regex(/^0\d{10}$/),
  password: z.string().min(6).max(200),
  meta: z.record(z.string(), z.string()).optional(),
});

export const createConfirmedAccount = createServerFn({ method: "POST" })
  .inputValidator(schema)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = `s${data.phone.replace(/\D/g, "")}@ibda2.app`;
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
      user_metadata: data.meta ?? {},
    });
    if (error) return { ok: false as const, message: error.message };
    // بعد الإنشاء بندخل عادي من الكلاينت عشان الجلسة تتحفظ في المتصفح
    return { ok: true as const, email, userId: created.user?.id ?? null };
  });
