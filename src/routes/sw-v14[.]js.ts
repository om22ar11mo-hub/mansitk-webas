import { createFileRoute } from "@tanstack/react-router";
// مصدر الـservice worker بيتقرأ كنص خام من ملفه، وبينتقدم من راوت (مش ملف ثابت)
// عشان نقدر نتحكّم في الهيدرز: ممنوع يتكاش + صلاحية على الجذر.
import swSource from "../service-worker/sw-v14.js?raw";

export const Route = createFileRoute("/sw-v14.js")({
  server: {
    handlers: {
      GET: async () =>
        new Response(swSource, {
          headers: {
            "Content-Type": "text/javascript; charset=utf-8",
            "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
            Pragma: "no-cache",
            "Service-Worker-Allowed": "/",
          },
        }),
    },
  },
});
