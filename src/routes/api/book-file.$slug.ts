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

        // الملف محمي: لازم تذكرة صالحة من حساب مسجّل
        const { verifyFileTicket } = await import("@/lib/file-ticket.server");
        const search = new URL(request.url).searchParams;
        if (!verifyFileTicket(params.slug, search.get("t"), search.get("exp"))) {
          // لو حد فتح الرابط ده في المتصفح مباشرة (زائر أو جلسة منتهية) منرميلوش
          // نص ٤٠١ خام — بنحوّله على صفحة الدخول ويرجع لنفس الكتاب بعدها.
          const accept = request.headers.get("accept") ?? "";
          if (accept.includes("text/html")) {
            return new Response(null, {
              status: 302,
              headers: {
                Location: `/auth?next=${encodeURIComponent(`/b/${params.slug}`)}`,
                "Cache-Control": "no-store",
              },
            });
          }
          return new Response("الملف ده متاح لحساب مسجّل بس — سجّل دخولك الأول", {
            status: 401,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }

        const { data: row } = await supabaseAdmin
          .from("books")
          .select("id, title, file_url, download_count")
          .eq("slug", params.slug)
          .maybeSingle();

        if (!row?.file_url || !isSafeObjectKey(row.file_url)) {
          return new Response("الملف مش موجود", { status: 404 });
        }

        const wantsDownload = new URL(request.url).searchParams.get("dl") === "1";
        // اسم الملف اللي المستخدم هيشوفه: عنوان الكتاب، مش اسم التخزين
        const filename = `${String(row.title ?? "book").replace(/["\\]/g, "").slice(0, 80)}.pdf`;

        // بنحوّل الطلب على R2 بلينك موقّع عشر دقايق بدل ما نمرّر البايتات من
        // الـWorker: بيوفّر حدود الطلبات، والـRange بيتعامل معاه R2 نفسه.
        const signed = await presignR2Url(row.file_url, {
          method: "GET",
          expiresInSeconds: 600,
          downloadName: wantsDownload ? filename : undefined,
        });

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

        return new Response(null, {
          status: 302,
          headers: {
            Location: signed,
            "Cache-Control": "private, max-age=60",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
      HEAD: async ({ request, params }: { request: Request; params: { slug: string } }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        if (!isSafeSlug(params.slug)) return badRequest();
        const { verifyFileTicket } = await import("@/lib/file-ticket.server");
        const q = new URL(request.url).searchParams;
        if (!verifyFileTicket(params.slug, q.get("t"), q.get("exp"))) {
          return new Response(null, { status: 401 });
        }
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
