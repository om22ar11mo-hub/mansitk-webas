// فحص بسيط: هل فيه حساب بالرقم ده أصلاً؟ بيتنفذ على السيرفر بمفتاح الخدمة
// (جدول البروفايلات مش مقروء للزائر)، ويرجّع true/false بس — مفيش أي بيانات تانية.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";


const schema = z.object({
  phone: z.string().trim().regex(/^0\d{10}$/),
});

export const accountExists = createServerFn({ method: "POST" })
  .inputValidator(schema)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("phone", data.phone)
      .maybeSingle();
    if (error) return { exists: null as boolean | null };
    return { exists: !!row };
  });
