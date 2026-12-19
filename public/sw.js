/* منصتك — الـservice worker القديم (/sw.js) بيعالج نفسه بنفسه.
   النسخة الجديدة بقت على /sw-v14.js. أي جهاز لسه شايل النسخة القديمة، أول ما
   المتصفح يفحص الملف ده (بيحصل مع كل فتح/تنقل) هينزّل النسخة دي، وهي:
   1) بتاخد السيطرة فورًا، 2) بتلغي تسجيل نفسها، 3) بتعمل تحديث لكل صفحة مفتوحة
   عشان الصفحة تحمّل التطبيق الجديد ويسجّل /sw-v14.js — من غير أي تدخل من المستخدم. */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        await self.clients.claim();
      } catch {
        /* ignore */
      }
      try {
        await self.registration.unregister();
      } catch {
        /* ignore */
      }
      try {
        const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        await Promise.all(
          clients.map((client) =>
            "navigate" in client ? client.navigate(client.url).catch(() => undefined) : undefined,
          ),
        );
      } catch {
        /* ignore */
      }
    })(),
  );
});
