import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { phoneToEmail } from "@/lib/consts";

/**
 * Tells the sign-in screen whether a phone number already has an account, so we
 * can either show "wrong password" or push the student to the sign-up tab.
 * Returns a boolean only — never any account data.
 */
export const accountExists = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ phone: z.string().trim().regex(/^0\d{10}$/) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = phoneToEmail(data.phone).toLowerCase();
    const { data: list } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    return { exists: Boolean(list?.users?.some((u) => u.email?.toLowerCase() === email)) };
  });
