// بوابة لوحة صاحب المنصة: بيرجّع { owner } بعد التحقق من الرقم على السيرفر.
// كل الفحص على السيرفر (التوكن + الرقم من البروفايل) — الواجهة بتعرض النتيجة بس.
import { createFileRoute } from "@tanstack/react-router";
import { isOwnerUser, userIdFromRequest } from "@/lib/owner-dashboard.server";

/** تشخيص مؤقت: بيسجّل شكل الطلب من غير أرقام كاملة ولا توكنات. */
async function debugRow(row: Record<string, unknown>) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("owner_gate_debug").insert(row);
  } catch {
    /* التشخيص مش هيوقف البوابة */
  }
}

export const Route = createFileRoute("/api/owner/gate")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const auth = request.headers.get("authorization") || "";
        const hasToken = auth.startsWith("Bearer ") && auth.length > 20;
        const uid = await userIdFromRequest(request);
        let owner = false;
        let profileFound = false;
        let phone = "";
        let err: string | null = null;
        try {
          if (uid) {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { data } = await supabaseAdmin.from("profiles").select("phone").eq("id", uid).maybeSingle();
            profileFound = Boolean(data);
            phone = String((data as { phone?: string | null } | null)?.phone ?? "").replace(/\D/g, "");
            owner = await isOwnerUser(uid);
          }
        } catch (e: any) {
          err = String(e?.message ?? e).slice(0, 120);
        }
        const { OWNER_PHONE_DEBUG } = await import("@/lib/owner-dashboard.server");
        await debugRow({
          has_token: hasToken,
          uid_prefix: uid ? uid.slice(0, 8) : null,
          profile_found: profileFound,
          phone_len: phone.length,
          phone_last4: phone.slice(-4) || null,
          owner_phone_last4: String(OWNER_PHONE_DEBUG ?? "").slice(-4) || null,
          owner,
          err,
        });
        if (!uid) return Response.json({ owner: false }, { status: 401 });
        return Response.json({ owner });
      },
    },
  },
});
