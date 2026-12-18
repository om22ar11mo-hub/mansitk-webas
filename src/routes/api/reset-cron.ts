// نقطة داخلية بيناديها worker الـcron كل ٥ دقايق — محمية بهيدر سرّي.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/reset-cron")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const secret = process.env.CRON_SECRET ?? "";
        const given = request.headers.get("x-cron-secret") ?? "";
        if (!secret || given !== secret) return new Response("forbidden", { status: 403 });
        const { processPendingResetRequests } = await import("@/lib/password-reset.functions");
        return Response.json(await processPendingResetRequests());
      },
    },
  },
});
