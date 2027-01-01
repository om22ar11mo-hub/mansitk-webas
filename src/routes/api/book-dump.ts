// أداة داخلية (محمية بسر الـcron): بترجّع لينك موقّع مؤقت لملف كتاب من R2،
// عشان نجيب نصوص الكتب ونبني بنك الأسئلة من بره المتصفح.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/book-dump")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const secret = process.env.CRON_SECRET ?? "";
        if (!secret || request.headers.get("x-cron-secret") !== secret) {
          return new Response("forbidden", { status: 403 });
        }
        const id = new URL(request.url).searchParams.get("id") ?? "";
        if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "bad id" }, { status: 400 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { presignR2Url } = await import("@/lib/r2.server");
        const { data } = await supabaseAdmin
          .from("books")
          .select("id, title, file_url")
          .eq("id", id)
          .maybeSingle();
        if (!data?.file_url) return Response.json({ error: "not found" }, { status: 404 });
        const url = await presignR2Url(data.file_url, { method: "GET", expiresInSeconds: 900 });
        return Response.json({ id: data.id, title: data.title, url });
      },
    },
  },
});
