import type { ErrorComponentProps } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { attachQueryPersistence, hydrateAllQueries } from "@/lib/query-persist";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { LogoMark } from "@/components/LogoMark";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { AuthProvider } from "@/hooks/use-auth";
import { Toaster } from "@/components/ui/sonner";
import { RouteError } from "@/components/RouteError";
import { GATE_GUARD } from "@/lib/gate-guard";


/** بيفتح آخر نسخة محفوظة من بيانات الشاشات، وبيحفظ كل نتيجة ناجحة. */
function OfflineDataSetup() {
  const qc = useQueryClient();
  useEffect(() => {
    hydrateAllQueries(qc);
    return attachQueryPersistence(qc);
  }, [qc]);
  return null;
}

/** بيسجّل الـservice worker (بيشتغل مع manifest عشان التطبيق يتثبت ويفتح أوفلاين). */
function PwaSetup() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    if (location.hostname === "localhost" || location.protocol !== "https:") return;
    // بنخزّن الملفات اللي الصفحة حملتها فعلاً (chunks)، عشان الصفحة تفتح أوفلاين
    const cacheLoadedAssets = () => {
      const urls = performance
        .getEntriesByType("resource")
        .map((e) => e.name)
        .filter((u) => u.includes("/assets/") || u.includes("/fonts/"))
        .map((u) => {
          try {
            const parsed = new URL(u);
            return parsed.origin === location.origin ? parsed.pathname : "";
          } catch {
            return "";
          }
        })
        .filter(Boolean);
      if (urls.length === 0) return;
      navigator.serviceWorker.ready
        .then((reg) => reg.active?.postMessage({ type: "CACHE_URLS", urls: [...new Set(urls)] }))
        .catch(() => undefined);
    };
    const warm = () => {
      navigator.serviceWorker.ready
        .then((reg) => {
          reg.active?.postMessage({ type: "WARM_SHELL" });
          cacheLoadedAssets();
          setTimeout(cacheLoadedAssets, 6000);
        })
        .catch(() => undefined);
    };
    const checkUpdate = (reg?: ServiceWorkerRegistration | null) => {
      const target = reg ?? null;
      if (target) void target.update().catch(() => undefined);
      else
        navigator.serviceWorker
          .getRegistration()
          .then((r) => r?.update())
          .catch(() => undefined);
    };
    const register = () => {
      navigator.serviceWorker
        // updateViaCache: none = المتصفح يسأل على نسخة جديدة من الملف نفسه كل مرة،
        // عشان تحديثات الأوفلاين توصل للجهاز فورًا مش بعد ساعات.
        .register("/sw-v15.js", { scope: "/", updateViaCache: "none" })
        .then((reg) => {
          warm();
          checkUpdate(reg);
          // فحص التحديث كمان كل ما المستخدم يرجع للتطبيق أو يفتح تاب تاني
          document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") checkUpdate(reg);
          });
          window.addEventListener("focus", () => checkUpdate(reg));
          window.addEventListener("online", () => checkUpdate(reg));
          setInterval(() => checkUpdate(reg), 30 * 60 * 1000);
        })
        .catch(() => undefined);
    };
    // أول ما الـservice worker الجديد يمسك الصفحة: نعيد التحميل مرة واحدة
    // عشان أي جهاز عليه نسخة قديمة يطلع من الشاشة العالقة بدل ما يفضل عليها.
    const onControllerChange = () => {
      if (sessionStorage.getItem("mtk-sw-reloaded") === "1") return;
      sessionStorage.setItem("mtk-sw-reloaded", "1");
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    // لو فيه نسخة جديدة جاهزة ومستنية، بنعرض شريط صغير بدل ما نسيبها معلّقة
    const watchWaiting = () => {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return;
        if (reg.waiting) setWaiting(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const sw = reg.installing;
          if (!sw) return;
          sw.addEventListener("statechange", () => {
            if (sw.state === "installed" && navigator.serviceWorker.controller) setWaiting(sw);
          });
        });
      });
    };

    if (document.readyState === "complete") {
      register();
      watchWaiting();
    } else
      window.addEventListener(
        "load",
        () => {
          register();
          watchWaiting();
        },
        { once: true },
      );
  }, []);

  if (!waiting) return null;
  return (
    <div
      dir="rtl"
      className="fixed inset-x-3 bottom-20 z-[60] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-primary px-4 py-3 text-primary-foreground shadow-card"
    >
      <span className="text-xs font-bold">فيه تحديث جديد للتطبيق</span>
      <button
        type="button"
        onClick={() => {
          waiting.postMessage("SKIP_WAITING");
          setTimeout(() => window.location.reload(), 250);
        }}
        className="rounded-xl bg-white/20 px-3 py-2 text-xs font-extrabold"
      >
        تحديث دلوقتي
      </button>
    </div>
  );
}

function NotFoundComponent() {
  useEffect(() => {
    const p = window.location.pathname.replace(/\/+$/, "");
    if (p === "/index" || p === "/index.html") window.location.replace("/");
  }, []);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">الصفحة دي مش موجودة</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          الرابط غلط أو الصفحة اتنقلت. ارجع للرئيسية وكمّل مذاكرتك.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error }: ErrorComponentProps) {
  console.error(error);
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);
  // نفس صفحة الخطأ العربية الموحّدة: سبب مفهوم وزرار واحد، من غير أي إنجليزي.
  return <RouteError error={error} />;
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
          meta: [
      { charSet: "utf-8" },
      { name: "theme-color", content: "#1d5557" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "منصتك" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "google-site-verification", content: "FBkauS7ZjoWwER_2O-eZr-ocyG25x-v011NdDj0d0I8" },
      { name: "google-site-verification", content: "_lTvQ4F31r10UbQBfq9ia--y3hn42G8Ql2gN_-eUPM4" },
      { title: "منصتك | مذكرات وكتب PDF وفيديوهات بكالوريا وثانوية عامة" },
      {
        name: "description",
        content: "منصتك — مكتبة مذكرات وكتب PDF وفيديوهات شرح لطلاب البكالوريا والثانوية العامة في مصر، مع مساعد ذكي للمذاكرة.",
      },
      {
        name: "keywords",
        content: "منصتك, منصة عمرو وعلاء, منصة عمرو وعلاء التعليمية, منصتك التعليمية, ابدأ التعلم, مكتبة مذكرات ثانوية عامة, كتب تعليمية PDF, شروحات الثانوية",
      },
      { property: "og:title", content: "منصتك | www.mansitk.workers.dev" },
      { property: "og:description", content: "منصة تعليمية متكاملة للطلاب: مذكرات، كورس وفيديوهات، ومساعد ذكي لحل المسائل." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://www.mansitk.workers.dev" },
      { property: "og:site_name", content: "منصتك" },
      { property: "og:image", content: "https://www.mansitk.workers.dev/og-image.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "منصتك — كل حاجة لثانوي في مكان واحد" },
      { property: "og:locale", content: "ar_EG" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://www.mansitk.workers.dev/og-image.png" },
      { name: "twitter:title", content: "منصتك | www.mansitk.workers.dev" },
      { name: "twitter:description", content: "منصة تعليمية متكاملة للطلاب: مذكرات، كورس وفيديوهات، ومساعد ذكي لحل المسائل." },
    ],  
    links: [
      { rel: "canonical", href: "https://www.mansitk.workers.dev" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "stylesheet", href: appCss },
      // Cairo is self-hosted (public/fonts) — no request to fonts.googleapis.com/gstatic.com.
      { rel: "preload", href: "/fonts/cairo-arabic.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "preload", href: "/fonts/cairo-latin.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      // خط العناوين (Lalezar) بيظهر فوق الطية في الرئيسية — نحمّله بدري
      { rel: "preload", href: "/fonts/lalezar.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

/*
 * Boot splash: rendered on the server and painted with the first byte, so a student
 * sees the brand instead of a blank screen while the app's JS loads and the session
 * is resolved. Styles are inlined in <head> so they never wait on a stylesheet.
 */
const BOOT_CSS = `
#mtk-boot{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:#FAF3E6;padding:24px;transition:opacity .28s ease}
/* فيه جلسة؟ نعرض هيكل الشل (هيدر + محتوى + شريط) بدل اللوجو لوحده */
#mtk-shell{display:none;width:100%;max-width:520px;direction:rtl}
.mtk-has-session #mtk-shell{display:block}
.mtk-has-session #mtk-boot .mtk-mark{width:96px;margin:0 auto 18px}
#mtk-shell .mtk-bar{height:44px;border-radius:14px;background:#1d5557;opacity:.14}
#mtk-shell .mtk-row{height:48px;border-radius:12px;background:#2a2018;opacity:.07;margin-top:14px}
#mtk-shell .mtk-hero{height:150px;border-radius:22px;background:#2a2018;opacity:.07;margin-top:16px}
#mtk-shell .mtk-grid{display:grid;grid-template-columns:1fr 1fr;gap:11px;margin-top:16px}
#mtk-shell .mtk-grid span{height:114px;border-radius:18px;background:#2a2018;opacity:.07}
#mtk-shell .mtk-nav{height:58px;border-radius:999px;background:#2a2018;opacity:.07;margin-top:18px}
#mtk-boot.mtk-boot--done,.mtk-booted #mtk-boot{opacity:0;visibility:hidden;pointer-events:none}
#mtk-boot .mtk-mark{width:156px;height:auto;max-width:64vw}
/* الشتلة بتترسم خط خط، ولو التحميل لسه شغال بتبدأ من الأول تاني */
#mtk-boot .mtk-d1,#mtk-boot .mtk-d2,#mtk-boot .mtk-d3,#mtk-boot .mtk-d4{stroke-dasharray:1;stroke-dashoffset:1}
#mtk-boot .mtk-d1{animation:mtk-draw1 3.6s ease-in-out infinite}
#mtk-boot .mtk-d2{animation:mtk-draw2 3.6s ease-in-out infinite}
#mtk-boot .mtk-d3{animation:mtk-draw3 3.6s ease-in-out infinite}
#mtk-boot .mtk-d4{animation:mtk-draw4 3.6s ease-in-out infinite}
#mtk-boot .mtk-f1,#mtk-boot .mtk-f2{clip-path:inset(0 100% 0 0)}
#mtk-boot .mtk-f1{animation:mtk-scribble1 3.6s ease-in-out infinite}
#mtk-boot .mtk-f2{animation:mtk-scribble2 3.6s ease-in-out infinite}
@keyframes mtk-draw1{0%,8%{stroke-dashoffset:1}32%,92%{stroke-dashoffset:0}100%{stroke-dashoffset:1}}
@keyframes mtk-draw2{0%,26%{stroke-dashoffset:1}50%,92%{stroke-dashoffset:0}100%{stroke-dashoffset:1}}
@keyframes mtk-draw3{0%,44%{stroke-dashoffset:1}68%,92%{stroke-dashoffset:0}100%{stroke-dashoffset:1}}
@keyframes mtk-draw4{0%,58%{stroke-dashoffset:1}76%,92%{stroke-dashoffset:0}100%{stroke-dashoffset:1}}
@keyframes mtk-scribble1{0%,52%{clip-path:inset(0 100% 0 0)}60%{clip-path:inset(0 46% 0 0)}66%{clip-path:inset(0 58% 0 0)}74%{clip-path:inset(0 18% 0 0)}80%{clip-path:inset(0 24% 0 0)}88%,92%{clip-path:inset(0 0 0 0)}100%{clip-path:inset(0 100% 0 0)}}
@keyframes mtk-scribble2{0%,66%{clip-path:inset(0 100% 0 0)}73%{clip-path:inset(0 52% 0 0)}78%{clip-path:inset(0 60% 0 0)}85%{clip-path:inset(0 16% 0 0)}89%{clip-path:inset(0 20% 0 0)}93%,96%{clip-path:inset(0 0 0 0)}100%{clip-path:inset(0 100% 0 0)}}
@media (prefers-reduced-motion:reduce){#mtk-boot .mtk-d1,#mtk-boot .mtk-d2,#mtk-boot .mtk-d3,#mtk-boot .mtk-d4{animation:none;stroke-dashoffset:0}#mtk-boot .mtk-f1,#mtk-boot .mtk-f2{animation:none;clip-path:none}}
`;

const JSON_LD = `{"@context":"https://schema.org","@graph":[{"@type":"Organization","@id":"https://www.mansitk.workers.dev/#org","name":"منصتك","alternateName":["منصة منصتك","منصتك التعليمية"],"url":"https://www.mansitk.workers.dev/","logo":"https://www.mansitk.workers.dev/icons/icon-512.png","description":"منصة تعليمية مصرية للبكالوريا والثانوية العامة: مذكرات وكتب PDF، فيديوهات شرح، ومساعد ذكي."},{"@type":"WebSite","@id":"https://www.mansitk.workers.dev/#site","name":"منصتك","url":"https://www.mansitk.workers.dev/","inLanguage":"ar","publisher":{"@id":"https://www.mansitk.workers.dev/#org"},"description":"مكتبة مذكرات وكتب PDF وفيديوهات شرح لطلاب البكالوريا والثانوية العامة.","potentialAction":{"@type":"SearchAction","target":"https://www.mansitk.workers.dev/search?q={search_term_string}","query-input":"required name=search_term_string"}}]}`;

const RECOVERY_SCRIPT = `(function(){try{
var KEY="mansitk_chunk_recover_v1";
function canRecover(){try{if(navigator.onLine===false)return false;var c=navigator.connection;if(c&&/(^|-)2g$/.test(c.effectiveType||""))return false;var last=Number(sessionStorage.getItem(KEY)||0)||0;if(Date.now()-last<15000)return false;sessionStorage.setItem(KEY,String(Date.now()));return true;}catch(e){return false;}}
function recover(){if(!canRecover())return;window.location.reload();}
window.__mtkRecover=recover;
function isChunk(m){return /dynamically imported module|Importing a module script failed|Loading chunk|Unable to preload CSS|Failed to fetch dynamically/i.test(String(m||""));}
window.addEventListener("vite:preloadError",function(e){try{e.preventDefault();}catch(_){}recover();});
window.addEventListener("unhandledrejection",function(e){var m=(e&&e.reason&&(e.reason.message||e.reason))||"";if(isChunk(m))recover();});
window.addEventListener("error",function(e){var m=(e&&(e.message||(e.target&&e.target.src)))||"";if(isChunk(m))recover();});
window.addEventListener("load",function(){setTimeout(function(){if(!window.__mtkAppReady)recover();},12000);});
}catch(e){}})();`;

function BootSplash({ done }: { done: boolean }) {
  // لو الـJS وقع (نسخة قديمة في الكاش مثلاً) الصفحة بتفضل على شاشة البداية للأبد.
  // السكربت ده بيدي فرصة ٩ ثواني، وبعدها يعيد التحميل مرة واحدة عشان يجيب
  // نسخة جديدة، ولو لسه واقف بيشيل الشاشة عشان الطالب يشوف صفحة فيها محتوى.
  const failsafe = `(function(){
  var mounted=function(){return document.documentElement.classList.contains('mtk-booted');};
  var hide=function(){var el=document.getElementById('mtk-boot'); if(el){el.classList.add('mtk-boot--done');}};
  var slow=function(){var el=document.getElementById('mtk-slow'); if(el){el.hidden=false;}};
  // ٣ ثواني أقصى: الشاشة تختفي مهما حصل عشان محدش يعلّق عليها
  setTimeout(function(){
    if(mounted()) return;
    hide();
    if(sessionStorage.getItem('mtk-boot-retry')!=='1'){
      sessionStorage.setItem('mtk-boot-retry','1');
      location.reload();
    }
  },3000);
  // لو لسه مش مفتوح بعد ٧ ثواني: رسالة «حاول تاني» بدل صفحة فاضية
  setTimeout(function(){ if(!mounted()) slow(); },7000);
  window.addEventListener('load',function(){setTimeout(function(){sessionStorage.removeItem('mtk-boot-retry');},15000);});
})();`;
  return (
    <div id="mtk-boot" className={done ? "mtk-boot--done" : undefined} aria-hidden={done}>
      <LogoMark animate colored className="mtk-mark" />
      <div id="mtk-shell" aria-hidden="true">
        <div className="mtk-bar" />
        <div className="mtk-row" />
        <div className="mtk-hero" />
        <div className="mtk-grid">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="mtk-nav" />
      </div>
      <div
        dangerouslySetInnerHTML={{
          __html:
            '<div id="mtk-slow" hidden dir="rtl" style="text-align:center;font-family:Cairo,system-ui,sans-serif">' +
            '<p style="font-size:14px;font-weight:700;color:#1d5557">الصفحة بتاخد وقت أطول من المعتاد</p>' +
            '<button type="button" onclick="location.reload()" style="margin-top:10px;border:0;border-radius:12px;background:#a63d22;color:#fffaf1;padding:10px 18px;font-size:14px;font-weight:800">حاول تاني</button>' +
            "</div>",
        }}
      />
      <script dangerouslySetInnerHTML={{ __html: failsafe }} />
    </div>
  );
}

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className="dark">
      <head>
        {/* بوابة الزائر: لازم تشتغل قبل أي باندل، عشان التحويل ميعتمدش على تحميل الـJS. */}
        <script dangerouslySetInnerHTML={{ __html: GATE_GUARD }} />
        <HeadContent />

        <style dangerouslySetInnerHTML={{ __html: BOOT_CSS }} />
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{if(sessionStorage.getItem("mansitk_booted_v1")==="1"){document.documentElement.classList.add("mtk-booted");}}catch(e){}' +
              ';try{if(Object.keys(localStorage).some(function(k){return k.indexOf("sb-")===0&&k.indexOf("-auth-token")>0;})){document.documentElement.classList.add("mtk-has-session");}}catch(e){}' +
              ';try{var _d=localStorage.getItem("mansitk-design")==="classic"?"classic":"g4";document.documentElement.dataset.design=_d;document.documentElement.classList.toggle("design-g4",_d==="g4");}catch(e){}',
          }}
        />
        {/* تعافي من نسخة قديمة بعد deploy: بيشتغل قبل أي React، عشان حتى لو
            الصفحة ما اشتغلتش خالص (ملفات JS قديمة/مش موجودة) تتحدّث لوحدها مرة. */}
        <script dangerouslySetInnerHTML={{ __html: RECOVERY_SCRIPT }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON_LD }} />
      </head>
      <body>
        {children}
        <PwaSetup />
        <Scripts />
      </body>
    </html>
  );
}

/** بيعمل fade خفيف (160ms) لما المسار يتغيّر — من غير ما يعيد تركيب الصفحة. */
function RouteFade({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // لوحة الإدارة من غير أي حركة
    if (pathname.startsWith("/admin")) {
      el.classList.remove("mtk-route-in");
      return;
    }
    el.classList.remove("mtk-route-in");
    // إعادة تشغيل الأنيميشن من غير ما نعمل reflow كامل
    void el.offsetWidth;
    el.classList.add("mtk-route-in");
  }, [pathname]);
  return (
    <div ref={ref} className="mtk-route">
      {children}
    </div>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => {
    // علامة إن التطبيق اشتغل فعلاً — الـwatchdog في <head> بيعتمد عليها.
    (window as unknown as { __mtkAppReady?: boolean }).__mtkAppReady = true;
  }, []);
  // Hide the splash once the first real route has rendered (auth check + data done).
  const routeReady = useRouterState({
    select: (s) => {
      const last = s.matches[s.matches.length - 1];
      return Boolean(last && last.routeId !== "__root__" && last.status === "success");
    },
  });
  // الشاشة الترحيبية بتظهر مرة واحدة بس في الجلسة — التنقل بعد كده فوري
  const [booted, setBooted] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return sessionStorage.getItem("mansitk_booted_v1") === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (booted) return;
    if (routeReady) {
      setBooted(true);
      try {
        sessionStorage.setItem("mansitk_booted_v1", "1");
      } catch {
        /* ignore */
      }
      return;
    }
    // Safety net: never leave a student staring at the splash if something hangs.
    const t = setTimeout(() => setBooted(true), 7000);
    return () => clearTimeout(t);
  }, [routeReady]);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <OfflineDataSetup />
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <RouteFade>
          <Outlet />
        </RouteFade>
        <Toaster position="top-center" richColors />
        <BootSplash done={booted} />
      </AuthProvider>
    </QueryClientProvider>
  );
}

