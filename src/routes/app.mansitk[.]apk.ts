// لينك ثابت لتنزيل تطبيق أندرويد: /app/mansitk.apk
// الملف مخزّن في R2 تحت المفتاح app/mansitk.apk (نفس البكت الخاص، مش عام)،
// والراوت ده هو البوابة الوحيدة له: بيوقّع لينك عشر دقايق ويحوّل عليه.
import { createFileRoute } from "@tanstack/react-router";

const APK_KEY = "app/mansitk.apk";

export const Route = createFileRoute("/app/mansitk.apk")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { presignR2Url } = await import("@/lib/r2.server");
          const signed = await presignR2Url(APK_KEY, {
            method: "GET",
            expiresInSeconds: 600,
            downloadName: "mansitk.apk",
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
