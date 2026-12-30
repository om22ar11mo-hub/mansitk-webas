// بوابة لوحة صاحب المنصة: بيرجّع { owner } بعد التحقق من الرقم على السيرفر.
import { createFileRoute } from "@tanstack/react-router";
import { isOwnerUser, userIdFromRequest } from "@/lib/owner-dashboard.server";

export const Route = createFileRoute("/api/owner/gate")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const uid = await userIdFromRequest(request);
        if (!uid) return Response.json({ owner: false }, { status: 401 });
        return Response.json({ owner: await isOwnerUser(uid) });
      },
    },
  },
});
