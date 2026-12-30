// أرقام صاحب المنصة. الصلاحية دور من السيرفر (app_metadata)، وأي حساب تاني بياخد 403.
import { createFileRoute } from "@tanstack/react-router";
import { buildOwnerDashboard, isOwnerUser, userIdFromRequest } from "@/lib/owner-dashboard.server";

export const Route = createFileRoute("/api/owner/dashboard")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const uid = await userIdFromRequest(request);
        if (!uid) return Response.json({ error: "غير مصرح" }, { status: 401 });
        if (!(await isOwnerUser(uid))) return Response.json({ error: "غير مصرح" }, { status: 403 });
        return Response.json(await buildOwnerDashboard(), { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
