// تقديم ملف الكتاب من الـWorker نفسه (البكت فاضل private).
// اللينك ده ثابت: /api/book-file/<slug> — بيشتغل من غير تسجيل دخول،
// وبيمرّر طلبات Range عشان قارئ الـPDF يشتغل صح.
import { createFileRoute } from "@tanstack/react-router";

// الـslug بيتبني من md5(id) وبس: 10 حروف hex صغيرة. أي حاجة تانية مرفوضة
// قبل ما نوصل للداتابيز، وأي محاولة لتمرير مسار (.. أو / أو \\) بترجع 400.
const SLUG_RE = /^[a-z0-9]{6,32}$/i;

function isSafeSlug(slug: string | undefined): slug is string {
  if (!slug) return false;
  if (slug.includes("..") || slug.includes("/") || slug.includes("\\") || slug.includes("%")) return false;
  return SLUG_RE.test(slug);
}

// مفتاح التخزين لازم يكون مفتاح object عادي جوه البكت: مفيش مسار مطلق،
// مفيش رجوع للخلف، مفيش بروتوكول.
function isSafeObjectKey(key: string): boolean {
  if (!key || key.length > 512) return false;
  if (key.startsWith("/") || key.startsWith(".")) return false;
  if (key.includes("..") || key.includes("\\") || key.includes("://")) return false;
  return true;
}

// النوع المسموح بيتحدد من امتداد الملف المسجّل في صف الكتاب، مش من رد التخزين.
function contentTypeFor(key: string): string {
  const ext = key.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "pdf":
      return "application/pdf";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "mp4":
      return "video/mp4";
    default:
      return "application/octet-stream";
  }
}

function badRequest() {
  return new Response("طلب غير صالح", { status: 400 });
}

export const Route = createFileRoute("/api/book-file/$slug")({
  server: {
    handlers: {
      GET: async ({ request, params }: { request: Request; params: { slug: string } }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { presignR2Url } = await import("@/lib/r2.server");

        if (!isSafeSlug(params.slug)) return badRequest();

        const { data: row } = await supabaseAdmin
          .from("books")
          .select("id, title, file_url, download_count")
          .eq("slug", params.slug)
          .maybeSingle();

        if (!row?.file_url || !isSafeObjectKey(row.file_url)) {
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
        // النوع بيتحدد من امتداد المفتاح المسجّل في الداتابيز، مش من رد التخزين.
        headers.set("Content-Type", contentTypeFor(row.file_url));
        headers.set("X-Content-Type-Options", "nosniff");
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
        if (!isSafeSlug(params.slug)) return badRequest();
        const { data: row } = await supabaseAdmin
          .from("books")
          .select("id")
          .eq("slug", params.slug)
          .maybeSingle();
        if (!row) return new Response(null, { status: 404 });
        return new Response(null, {
          status: 200,
          headers: {
            "Content-Type": "application/pdf",
            "Accept-Ranges": "bytes",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
