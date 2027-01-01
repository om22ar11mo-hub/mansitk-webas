import { createFileRoute } from "@tanstack/react-router";
// نفس السكربت بالظبط على المسار القديم كمان: الأجهزة اللي عليها نسخة قديمة من
// الموقع لسه بتسجّل /sw-v14.js، فلو رجّعنا 404 مش هتتحدّث أبدًا. بالطريقة دي
// أي جهاز قديم ياخد الكود الجديد من نفس اللينك اللي متسجّل عليه.
import swSource from "../service-worker/sw-v15.js?raw";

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
