// أول تشغيل للتطبيق على جهاز: POST /api/app/hello  { device_id, phone? }
// بيسجّل التركيب مرة واحدة لكل جهاز، فبنعرف الفرق بين «نزّل» و«ركّب».
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS },
  });
}

export const Route = createFileRoute("/api/app/hello")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),

      POST: async ({ request }: { request: Request }) => {
        try {
          let body: { device_id?: string; phone?: string } = {};
          try {
            body = await request.json();
          } catch {
            return json({ error: "جسم الطلب لازم يكون JSON" }, 400);
          }
          const deviceId = String(body.device_id ?? "").trim().slice(0, 120);
          if (!deviceId) return json({ error: "device_id مطلوب" }, 400);
          const phone = String(body.phone ?? "").replace(/\D/g, "").slice(0, 15) || null;

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: existing } = await supabaseAdmin
            .from("app_events")
            .select("id")
            .eq("kind", "install")
            .eq("device_id", deviceId)
            .maybeSingle();

          if (existing?.id) {
            if (phone) {
              await supabaseAdmin.from("app_events").update({ phone }).eq("id", existing.id);
            }
            return json({ ok: true, first: false });
          }

          const { error } = await supabaseAdmin.from("app_events").insert({
            kind: "install",
            device_id: deviceId,
            phone,
            user_agent: (request.headers.get("user-agent") ?? "").slice(0, 200),
          });
          if (error && !/duplicate|unique/i.test(error.message)) return json({ error: error.message }, 500);
          return json({ ok: true, first: true });
        } catch (e: any) {
          console.error("app hello failed", e);
          return json({ error: String(e?.message ?? e) }, 500);
        }
      },
    },
  },
});
