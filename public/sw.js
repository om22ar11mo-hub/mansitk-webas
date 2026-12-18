/* منصتك — service worker
   قواعد ثابتة:
   - ممنوع كاش لأي صفحة أدمن أو أي مسار API أو طلبات المصادقة.
   - ملفات الطالب اللي حمّلها بتتخزن في كاش منفصل (mansitk-books) وعمرها ما تتمسح عند التحديث.
*/
const VERSION = "v4";
const SHELL = `mansitk-shell-${VERSION}`;
const BOOKS = "mansitk-books"; // بيانات المستخدم — مبنمسحهاش أبدًا
const PRECACHE = [
  "/offline-fallback.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];
// مسارات ممنوع تتكاش نهائيًا
const NEVER = [/^\/api\//, /^\/admin/, /^\/auth/, /^\/reset-password/, /^\/sw\.js$/, /^\/mcp/, /^\/\.well-known/];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(PRECACHE)).catch(() => undefined).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n !== SHELL && n !== BOOKS).map((n) => caches.delete(n)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

function isNever(pathname) {
  return NEVER.some((re) => re.test(pathname));
}

async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(request);
    if (res && res.ok && res.type === "basic") cache.put(request, res.clone()).catch(() => undefined);
    return res;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const offline = await cache.match("/offline-fallback.html");
    if (offline) return offline;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(SHELL);
  const cached = await cache.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res && res.ok && res.type === "basic") cache.put(request, res.clone()).catch(() => undefined);
  return res;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // سوبابيز و R2 بره الكاش خالص
  if (isNever(url.pathname)) return;

  // صفحات التنقل: الشبكة الأول، ولو مفيش نت نرجّع النسخة المخزنة أو صفحة الأوفلاين
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }

  // أصول ثابتة (سكربتات، ستايل، خطوط، صور، manifest)
  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/fonts/") ||
    url.pathname.startsWith("/icons/") ||
    /\.(?:css|js|woff2?|png|jpg|jpeg|webp|svg|ico|webmanifest)$/.test(url.pathname)
  ) {
    event.respondWith(cacheFirst(request));
  }
});

// ---- إشعارات ----
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }
  const title = payload.title || "منصتك";
  const options = {
    body: payload.body || "عندك جديد على منصتك",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    dir: "rtl",
    lang: "ar",
    data: { url: payload.url || "/" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clientList) {
        if (client.url.includes(self.location.origin)) {
          await client.focus();
          if ("navigate" in client) await client.navigate(target).catch(() => undefined);
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
