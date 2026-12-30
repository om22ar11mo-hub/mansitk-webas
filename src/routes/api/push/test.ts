// إشعار تجريبي لصاحب المنصة بس: بيتأكد من الجلسة ومن إن الحساب صاحب المنصة،
// وبعدين يبعت إشعار واحد على أجهزته. لو مالوش توكن مسجّل، بيبعت لكل الأجهزة.
// بيرجّع رد FCM بالأرقام بس (sent/failed/removed) — مفيش أي توكنات ولا بيانات تانية.
import { createFileRoute } from "@tanstack/react-router";
import { ownerMatch, userIdFromRequest } from "@/lib/owner-dashboard.server";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/push/test")({
  server: {
    handlers: {
      GET: async () => new Response("Method not allowed", { status: 405 }),
      POST: async ({ request }: { request: Request }) => {
        const uid = await userIdFromRequest(request);
        if (!uid) return json({ error: "غير مصرح" }, 401);

        let owner = false;
        try {
          owner = (await ownerMatch(uid)).owner;
        } catch {
          owner = false;
        }
        // نفس أسلوب بوابة صاحب المنصة: اللي مش صاحب المنصة يشوف 404 عادي
        if (!owner) return new Response("Not found", { status: 404 });

        let payload: { title?: string; body?: string } = {};
        try {
          payload = await request.json();
        } catch {
          return json({ error: "جسم الطلب لازم يكون JSON" }, 400);
        }
        const title = String(payload.title ?? "منصتك — إشعار تجريبي").trim().slice(0, 120);
        const body = String(payload.body ?? "لو وصلتك الرسالة دي، الإشعارات شغالة ✅").trim().slice(0, 400);
        if (!title) return json({ error: "العنوان مطلوب" }, 400);

        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { sendPush } = await import("@/lib/push.server");

          // توكنات صاحب المنصة نفسه الأول
          const { data: mine } = await supabaseAdmin
            .from("push_tokens")
            .select("token")
            .eq("user_id", uid)
            .limit(1);
          const hasOwnerToken = Boolean(mine && mine.length > 0);

          const result = hasOwnerToken
            ? await sendPush([uid], title, body, { kind: "test" })
            : await sendPush(null, title, body, { kind: "test" });

          return json({
            ok: true,
            target: hasOwnerToken ? "owner" : "all",
            sent: result.sent,
            failed: result.failed,
            removed: result.removed,
            ...(("error" in result && result.error) ? { error: result.error } : {}),
          });
        } catch (e: any) {
          return json({ ok: false, error: String(e?.message ?? e).slice(0, 200) }, 500);
        }
      },
    },
  },
});
