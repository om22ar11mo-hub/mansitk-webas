// لينك ثابت لتنزيل تطبيق أندرويد: /app/mansitk.apk
// الملف مخزّن في R2 تحت المفتاح app/mansitk.apk (البكت نفسه خاص، مش عام)،
// والراوت ده هو البوابة الوحيدة له: بيقرا الملف من R2 وبيقدّمه للتحميل
// بنوع APK واسم ملف ثابت، وبيشتغل مع Range عشان التنزيل يكمل لو اتقطع.
import { createFileRoute } from "@tanstack/react-router";

const APK_KEY = "app/mansitk.apk";

export const Route = createFileRoute("/app/mansitk.apk")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        try {
          const { r2FetchObject } = await import("@/lib/r2.server");
          const upstream = await r2FetchObject(APK_KEY, request);

          if (upstream.status === 404) {
            return new Response("ملف التطبيق لسه مش مرفوع", { status: 404 });
          }
          if (!upstream.ok && upstream.status !== 206) {
            return new Response("تعذّر تنزيل الملف", { status: 502 });
          }

          // عدّاد التنزيلات: بنسجّل مرة واحدة لكل تنزيل كامل (من غير Range)
          // في جدول app_events، والأرقام بتظهر في لوحة صاحب المنصة.
          if (!request.headers.get("range")) {
            try {
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              await supabaseAdmin.from("app_events").insert({
                kind: "download",
                user_agent: (request.headers.get("user-agent") ?? "").slice(0, 200),
              });
            } catch {
              // العدّاد مش هيوقف التنزيل
            }
          }

          const headers = new Headers();
          headers.set("Content-Type", "application/vnd.android.package-archive");
          headers.set("Content-Disposition", 'attachment; filename="mansitk.apk"');
          // الملف بيتحدّث على نفس المفتاح، فالكاش قصير
          headers.set("Cache-Control", "public, max-age=120");
          headers.set("Accept-Ranges", "bytes");
          for (const h of ["content-length", "content-range", "etag", "last-modified"]) {
            const v = upstream.headers.get(h);
            if (v) headers.set(h, v);
          }
          return new Response(upstream.body, { status: upstream.status, headers });
        } catch (e: any) {
          console.error("apk download failed", e);
          return new Response("ملف التطبيق مش متاح دلوقتي", { status: 503 });
        }
      },
    },
  },
});
