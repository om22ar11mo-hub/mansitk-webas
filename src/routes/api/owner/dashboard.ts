// أرقام صاحب المنصة. أي حساب تاني بياخد 404 (مش 403) عشان الصفحة تختفي تمامًا.
import { createFileRoute } from "@tanstack/react-router";
import { buildOwnerDashboard, isOwnerUser, userIdFromRequest } from "@/lib/owner-dashboard.server";

export const Route = createFileRoute("/api/owner/dashboard")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const uid = await userIdFromRequest(request);
        if (!uid) return new Response("Not found", { status: 404 });
        if (!(await isOwnerUser(uid))) return new Response("Not found", { status: 404 });
        return Response.json(await buildOwnerDashboard(), { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
