// سحب الطلبات اللي لينكها جاهز + تأكيد الإرسال. سيرفر لسيرفر بس (CRON_SECRET).
// اللينك مبيظهرش في أي رد بيوصل لمتصفح: المتصفح معندوش السر ده أصلًا.
import { createFileRoute } from "@tanstack/react-router";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  return !!secret && (request.headers.get("x-cron-secret") ?? "") === secret;
}

export const Route = createFileRoute("/api/reset-outbox")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        if (!authorized(request)) return new Response("forbidden", { status: 403 });
        const { listResetOutbox } = await import("@/lib/password-reset.functions");
        return Response.json(await listResetOutbox());
      },
      POST: async ({ request }: { request: Request }) => {
        if (!authorized(request)) return new Response("forbidden", { status: 403 });
        const body = (await request.json().catch(() => ({}))) as { ack?: unknown };
        const ids = Array.isArray(body.ack) ? body.ack.filter((x): x is string => typeof x === "string") : [];
        const { ackResetSent } = await import("@/lib/password-reset.functions");
        return Response.json(await ackResetSent(ids));
      },
    },
  },
});
