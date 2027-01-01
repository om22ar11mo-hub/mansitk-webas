// بوابة لوحة صاحب المنصة: بيرجّع { owner } بعد التحقق من الرقم على السيرفر.
// كل الفحص على السيرفر (التوكن + بيانات الحساب) — الواجهة بتعرض النتيجة بس.
import { createFileRoute } from "@tanstack/react-router";
import { ownerMatch, userIdFromRequest } from "@/lib/owner-dashboard.server";

export const Route = createFileRoute("/api/owner/gate")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const uid = await userIdFromRequest(request);
        if (!uid) return Response.json({ owner: false }, { status: 401 });
        try {
          const { owner } = await ownerMatch(uid);
          return Response.json({ owner });
        } catch {
          return Response.json({ owner: false });
        }
      },
    },
  },
});
