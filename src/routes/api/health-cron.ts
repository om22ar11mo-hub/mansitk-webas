// بينادي عليه الـcron كل ٥ دقايق: بيفحص الداتابيز، بيسجّل الفحص، وبيقرر
// لو لازم تنبيه (فشل مرتين ورا بعض) أو لو الاتصالات عدّت الحد.
import { createFileRoute } from "@tanstack/react-router";

const CONN_ALERT = 45;

export const Route = createFileRoute("/api/health-cron")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.CRON_SECRET ?? "";
        const given = request.headers.get("x-cron-secret") ?? "";
        if (!secret || given !== secret) return new Response("forbidden", { status: 403 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const started = Date.now();
        // للاختبار بس (بيحتاج نفس السر): بنسجّل فشل من غير ما نلمس الموقع
        const simulateFail = new URL(request.url).searchParams.get("simulate") === "fail";

        let dbOk = false;
        let connections: number | null = null;
        let maxConnections: number | null = null;
        if (simulateFail) {
          await supabaseAdmin.from("health_checks").insert({ ok: false, db_ok: false, connections: null, ms: 0 });
        } else
        try {
          const { error } = await supabaseAdmin.from("books").select("id", { head: true, count: "exact" }).limit(1);
          dbOk = !error;
          const { data: stats } = await supabaseAdmin.rpc("health_stats");
          if (stats && typeof stats === "object") {
            connections = (stats as any).connections ?? null;
            maxConnections = (stats as any).max_connections ?? null;
          }
        } catch {
          dbOk = false;
        }
        const ms = Date.now() - started;
        const ok = dbOk && (connections === null || connections < CONN_ALERT);

        if (!simulateFail) {
          await supabaseAdmin
            .from("health_checks")
            .insert({ ok, db_ok: dbOk, connections, ms })
            .then(() => undefined, () => undefined);
        }

        const { data: recent } = await supabaseAdmin
          .from("health_checks")
          .select("ok, db_ok, connections, checked_at")
          .order("checked_at", { ascending: false })
          .limit(3);

        const rows = recent ?? [];
        const twoFails = rows.length >= 2 && rows[0].ok === false && rows[1].ok === false;
        const thirdFailed = rows.length >= 3 && rows[2].ok === false;
        const connHigh = connections !== null && connections >= CONN_ALERT;

        // تنبيه مرة واحدة عند أول مرتين فشل متتاليين، ومرة عند رجوع الاتصالات للخطر
        const alert = (twoFails && !thirdFailed) || connHigh;

        // تنظيف: نحتفظ بآخر ٧ أيام بس
        if (Math.random() < 0.1) {
          const cutoff = new Date(Date.now() - 7 * 864e5).toISOString();
          await supabaseAdmin.from("health_checks").delete().lt("checked_at", cutoff).then(() => undefined, () => undefined);
        }

        const site = new URL(request.url).origin;
        return Response.json({
          ok,
          dbOk,
          ms,
          connections,
          maxConnections,
          alert,
          reason: twoFails ? "health_failed" : connHigh ? "connections_high" : null,
          site,
          checkedAt: new Date().toISOString(),
        });
      },
    },
  },
});
