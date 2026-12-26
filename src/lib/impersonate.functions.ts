// «دخول كمستخدم» للأدمن: بيدّي الأدمن جلسة قراءة كطالب معيّن من غير أي باسورد.
// بيتعمل بـmagiclink لمرة واحدة من السيرفر، وبعد التحقق من إن اللي بيطلب أدمن فعلاً.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const schema = z.object({ userId: z.string().uuid() });

export const startImpersonation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data, context }) => {
    // ١) الطالب اللي بيطلب لازم يكون أدمن
    const { data: callerRole } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!callerRole) throw new Error("Forbidden");

    if (data.userId === context.userId) throw new Error("SAME_USER");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // ٢) ممنوع «دخول كمستخدم» على أدمن تاني — الحسابات الإدارية مش بتتفتح بالطريقة دي
    const { data: targetRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", data.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (targetRole) throw new Error("CANNOT_IMPERSONATE_ADMIN");

    // ٣) نجيب بيانات الحساب المستهدف
    const { data: userRes, error: userErr } = await supabaseAdmin.auth.admin.getUserById(data.userId);
    const email = userRes?.user?.email;
    if (userErr || !email) throw new Error("USER_NOT_FOUND");

    const { data: prof } = await supabaseAdmin
      .from("profiles")
      .select("name")
      .eq("id", data.userId)
      .maybeSingle();

    // ٤) لينك دخول لمرة واحدة (مش باسورد، ومش بيتخزن)
    const { data: link, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email,
    });
    const tokenHash = link?.properties?.hashed_token;
    if (error || !tokenHash) throw new Error("LINK_FAILED");

    // ٥) نسجّل العملية في سجل النشاط
    await supabaseAdmin.from("activity").insert({
      user_id: context.userId,
      event: "دخول كمستخدم",
      detail: `${prof?.name ?? ""} — ${email}`.slice(0, 200),
    });

    return {
      ok: true as const,
      tokenHash,
      name: (prof?.name as string | null) ?? "طالب",
    };
  });
