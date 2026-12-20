// فحص صحة بسيط للمراقبة: بيرد 200 لو الموقع والداتابيز شغالين، و503 لو الداتابيز واقعة.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/healthz")({
  server: {
    handlers: {
      GET: async () => {
        const started = Date.now();
        let db = false;
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { error } = await supabaseAdmin.from("books").select("id", { head: true, count: "exact" }).limit(1);
          db = !error;
        } catch {
          db = false;
        }
        const body = {
          ok: db,
          db,
          ms: Date.now() - started,
          at: new Date().toISOString(),
        };
        return new Response(JSON.stringify(body), {
          status: db ? 200 : 503,
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        });
      },
    },
  },
});
