/* منصتك — service worker
   قواعد ثابتة:
   - ممنوع كاش لأي صفحة أدمن أو أي مسار API أو طلبات المصادقة.
   - ملفات الطالب اللي حمّلها بتتخزن في كاش منفصل (mansitk-books) وعمرها ما تتمسح عند التحديث.
   - قشرة التطبيق (HTML + JS + CSS) بتتخزن عند التثبيت، مش عند أول زيارة،
     عشان التطبيق يفتح من غير نت زي أي تطبيق متثبت.
*/
const VERSION = "v17";
const SHELL = `mansitk-shell-${VERSION}`;
const BOOKS = "mansitk-books"; // بيانات المستخدم — مبنمسحهاش أبدًا
const SHELL_HTML = "/__shell.html"; // نسخة HTML للتطبيق كله لما الصفحة المطلوبة مش متخزنة
const PRECACHE = [
  "/offline-fallback.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/apple-touch-icon.png",
  "/pdf.worker.min.mjs",
];
// الصفحات الأساسية اللي بنجهّزها بعد التثبيت
const WARM = ["/", "/library", "/account", "/offline"];
// مسارات ممنوع تتكاش نهائيًا
const NEVER = [
  /^\/api\//,
  /^\/auth/,
  /^\/reset-password/,
  // ملف الـservice worker نفسه ممنوع يتكاش أبدًا — لو اتكاش الجهاز بيفضل
  // على نسخة قديمة للأبد ومش بيتحدّث.
  /^\/sw-[^/]*\.js$/,
  /^\/sw\.js$/,
  /^\/mcp/,
  /^\/\.well-known/,
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      const withTimeout = (p, ms) =>
        Promise.race([p.catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);
      await withTimeout(cache.addAll(PRECACHE), 15000);
      await withTimeout(cacheAllAssets(cache), 25000);
      await withTimeout(warmShell(cache), 25000);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      // بنسيب نسختين قديمتين من الكاش: الجلسة اللي لسه مفتوحة على build قديم
      // محتاجة ملفاتها القديمة، ولو مسحناها على طول الصفحات بتقع بـ404.
      const shellVersion = (n) => {
        const m = /^mansitk-shell-v(\d+)$/.exec(n);
        return m ? Number(m[1]) : -1;
      };
      const oldShells = names
        .filter((n) => shellVersion(n) > 0 && n !== SHELL)
        .sort((a, b) => shellVersion(a) - shellVersion(b));
      const keepOld = new Set(oldShells.slice(-2));
      const keep = new Set([SHELL, BOOKS, ...keepOld]);
      await Promise.all(names.filter((n) => !keep.has(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data === "SKIP_WAITING") self.skipWaiting();
  if (data && data.type === "CACHE_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(
      caches.open(SHELL).then(async (cache) => {
        for (const u of data.urls.slice(0, 120)) {
          try {
            const url = new URL(u, self.location.origin);
            if (url.origin !== self.location.origin) continue;
            if (isNever(url.pathname)) continue;
            const hit = await cache.match(url.pathname);
            if (hit) continue;
            const res = await fetch(url.pathname, { credentials: "include" });
            if (res && res.ok && res.type === "basic") await cache.put(url.pathname, res.clone());
          } catch {
            /* نكمل الباقي */
          }
        }
      }),
    );
  }
  if (data && data.type === "WARM_SHELL") {
    event.waitUntil(
      caches
        .open(SHELL)
        .then(async (c) => {
          // المانيفست بيتغير مع كل deploy — بنجيب أسماء الملفات الجديدة
          // وبنخزّنها، عشان أي deploy جديد مايكسرش الفتح أوفلاين.
          await cacheAllAssets(c);
          await warmShell(c);
        })
        .catch(() => undefined),
    );
  }
});

function isNever(pathname) {
  return NEVER.some((re) => re.test(pathname));
}

/**
 * بيخزّن كل ملفات /assets من المانيفست اللي بيتولد وقت البناء.
 * من غير كده، التنقّل لصفحة ما اتزارتش قبل كده بيحاول يحمّل ملف مش موجود
 * وإحنا أوفلاين → صفحة خطأ. الملفات كلها ~٢ ميجا.
 */
async function cacheAllAssets(cache) {
  try {
    const res = await fetch("/assets-manifest.json", { cache: "no-store" });
    if (!res || !res.ok) return;
    const { files } = await res.json();
    if (!Array.isArray(files)) return;
    const chunk = 12;
    for (let i = 0; i < files.length; i += chunk) {
      await Promise.all(
        files.slice(i, i + chunk).map(async (u) => {
          try {
            const hit = await cache.match(u);
            if (hit) return;
            const r = await fetch(u, { credentials: "include" });
            if (r && r.ok && r.type === "basic") await cache.put(u, r.clone());
          } catch {
            /* نكمّل الباقي */
          }
        }),
      );
    }
  } catch {
    /* لو فشل، التنقّل هيتخزّن عند الاستخدام زي الأول */
  }
}

/** بيخزّن HTML الصفحات الأساسية + ملفات الـJS/CSS اللي بتشير لها. */
async function warmShell(cache) {
  for (const path of WARM) {
    try {
      const res = await fetch(path, { credentials: "include", cache: "no-store" });
      if (!res || !res.ok || res.type !== "basic") continue;
      const html = await res.clone().text();
      await cache.put(path, res.clone());
      if (path === "/") await cache.put(SHELL_HTML, res.clone());
      await cacheAssetsFromHtml(cache, html);
    } catch {
      // مفيش نت دلوقتي — مش مشكلة، بنحاول تاني في المرة الجاية
    }
  }
}

async function cacheAssetsFromHtml(cache, html) {
  const urls = new Set();
  const re = /(?:src|href)="(\/assets\/[^"]+)"/g;
  let m;
  while ((m = re.exec(html))) urls.add(m[1]);
  await Promise.all(
    [...urls].map(async (u) => {
      try {
        const cached = await cache.match(u);
        if (cached) return;
        const r = await fetch(u, { credentials: "include" });
        if (r && r.ok && r.type === "basic") await cache.put(u, r.clone());
      } catch {
        // تجاهل: الأصل ده هيتحمّل في زيارة تانية
      }
    }),
  );
}

async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(request);
    if (res && res.ok && res.type === "basic") {
      cache.put(request, res.clone()).catch(() => undefined);
      if (request.mode === "navigate") {
        const html = await res.clone().text();
        cacheAssetsFromHtml(cache, html).catch(() => undefined);
      }
    }
    return res;
  } catch (err) {
    // مفيش نت: بنرجّع أي نسخة مخزّنة عندنا، وبعدها قشرة التطبيق، وبعدها صفحة «مفيش نت».
    const tryMatch = async (key, opts) => {
      try {
        return await cache.match(key, opts);
      } catch {
        return undefined;
      }
    };
    const cached =
      (await tryMatch(request)) ||
      (await tryMatch(request, { ignoreSearch: true })) ||
      (await tryMatch(SHELL_HTML, { ignoreSearch: true })) ||
      (await tryMatch("/", { ignoreSearch: true })) ||
      (await tryMatch("/library", { ignoreSearch: true })) ||
      (await tryMatch("/offline-fallback.html", { ignoreSearch: true }));
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(SHELL);
  const cached = await cache.match(request, { ignoreSearch: true });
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

  // صفحات التنقل: الشبكة الأول، ولو مفيش نت نرجّع النسخة المخزنة أو قشرة التطبيق
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }

  // أصول ثابتة (سكربتات، ستايل، خطوط، صور، manifest)
  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/fonts/") ||
    url.pathname.startsWith("/icons/") ||
    /\.(?:css|js|mjs|woff2?|png|jpg|jpeg|webp|svg|ico|webmanifest)$/.test(url.pathname)
  ) {
    event.respondWith(cacheFirst(request));
  }
});

// ---- طابور الرفع: لما المتصفح يقول إن النت رجع ----
self.addEventListener("sync", (event) => {
  if (event.tag !== "mansitk-uploads") return;
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clientList) client.postMessage({ type: "FLUSH_UPLOADS" });
    })(),
  );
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
