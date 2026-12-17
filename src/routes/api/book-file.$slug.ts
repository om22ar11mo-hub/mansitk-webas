// تقديم ملف الكتاب من الـWorker نفسه (البكت فاضل private).
// اللينك ده ثابت: /api/book-file/<slug> — بيشتغل من غير تسجيل دخول،
// وبيمرّر طلبات Range عشان قارئ الـPDF يشتغل صح.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/book-file/$slug")({
  server: {
    handlers: {
      GET: async ({ request, params }: { request: Request; params: { slug: string } }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { presignR2Url } = await import("@/lib/r2.server");

        const { data: row } = await supabaseAdmin
          .from("books")
          .select("id, title, file_url, download_count")
          .eq("slug", params.slug)
          .maybeSingle();

        if (!row?.file_url) {
          return new Response("الملف مش موجود", { status: 404 });
        }

        const range = request.headers.get("range") || undefined;
        const signed = await presignR2Url(row.file_url, { method: "GET", expiresInSeconds: 600 });

        let upstream: Response;
        try {
          upstream = await fetch(signed, range ? { headers: { Range: range } } : undefined);
        } catch {
          return new Response("تعذر قراءة الملف", { status: 502 });
        }
        if (!upstream.ok && upstream.status !== 206) {
          return new Response("تعذر قراءة الملف", { status: 502 });
        }

        const wantsDownload = new URL(request.url).searchParams.get("dl") === "1";
        const filename = (row.file_url.split("/").pop() || "book.pdf").replace(/"/g, "");

        const headers = new Headers();
        headers.set("Content-Type", upstream.headers.get("content-type") || "application/pdf");
        const len = upstream.headers.get("content-length");
        if (len) headers.set("Content-Length", len);
        const cr = upstream.headers.get("content-range");
        if (cr) headers.set("Content-Range", cr);
        headers.set("Accept-Ranges", "bytes");
        headers.set(
          "Content-Disposition",
          `${wantsDownload ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(filename)}`,
        );
        headers.set("Cache-Control", "public, max-age=3600");

        if (wantsDownload) {
          void supabaseAdmin
            .from("books")
            .update({ download_count: (row.download_count ?? 0) + 1 })
            .eq("id", row.id)
            .then(
              () => undefined,
              () => undefined,
            );
        }

        return new Response(request.method === "HEAD" ? null : upstream.body, {
          status: upstream.status,
          headers,
        });
      },
      HEAD: async ({ params }: { params: { slug: string } }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: row } = await supabaseAdmin
          .from("books")
          .select("id")
          .eq("slug", params.slug)
          .maybeSingle();
        if (!row) return new Response(null, { status: 404 });
        return new Response(null, {
          status: 200,
          headers: { "Content-Type": "application/pdf", "Accept-Ranges": "bytes" },
        });
      },
    },
  },
});
