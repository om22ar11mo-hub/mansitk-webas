/* منصتك — بقايا الـservice worker القديم (/sw.js).
   النسخة الجديدة بقت على /sw-v14.js عشان أي جهاز عنده نسخة قديمة متخزنة
   يتخطاها تمامًا. الملف ده بيلغي تسجيل نفسه أول ما يتفعّل، ومش بيلمس أي كاش
   (النسخة الجديدة هي اللي بتنضّف الكاشات القديمة بأمان). */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        await self.registration.unregister();
      } catch {
        /* ignore */
      }
    })(),
  );
});
