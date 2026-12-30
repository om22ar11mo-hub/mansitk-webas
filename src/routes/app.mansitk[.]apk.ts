// لينك ثابت لتنزيل تطبيق أندرويد: /app/mansitk.apk
// الملف مخزّن في R2 تحت المفتاح app/mansitk.apk (البكت خاص، مش عام).
// الراوت بيرجّع 302 على لينك R2 موقّع صالح ساعة: التنزيل بيتم من R2 مباشرة
// (أسرع للموبايل، بيدعم الاستكمال Range، ومفيش أي تقطيع من الـWorker).
import { createFileRoute } from "@tanstack/react-router";

const APK_KEY = "app/mansitk.apk";
const APK_TYPE = "application/vnd.android.package-archive";

export const Route = createFileRoute("/app/mansitk.apk")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        try {
          // عدّاد محاولات التنزيل: مرة واحدة لكل ضغطة (من غير Range)، ومن غير الزيارات الأوتوماتيكية
          const ua = request.headers.get("user-agent") ?? "";
          const isProbe = Boolean(request.headers.get("range"));
          try {
            const { isAutomatedUa } = await import("@/lib/owner-dashboard.server");
            if (!isProbe && !isAutomatedUa(ua)) {
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              await supabaseAdmin.from("app_events").insert({
                kind: "download",
                user_agent: ua.slice(0, 200),
              });
            }
          } catch {
            /* العدّاد مش هيوقف التنزيل */
          }

          const { presignR2Url } = await import("@/lib/r2.server");
          const signed = await presignR2Url(APK_KEY, {
            method: "GET",
            expiresInSeconds: 3600,
            downloadName: "mansitk.apk",
            contentType: APK_TYPE,
          });
          return new Response(null, {
            status: 302,
            headers: { Location: signed, "Cache-Control": "no-store" },
          });
        } catch (e: any) {
          console.error("apk download failed", e);
          return new Response("ملف التطبيق مش متاح دلوقتي", { status: 503 });
        }
      },
    },
  },
});
