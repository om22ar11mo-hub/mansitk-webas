// الصفحة الرئيسية: نسخة عامة كاملة (SSR) للزائر وجوجل، ونسخة التطبيق للمسجّل.
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy } from "react";
import { PublicHome } from "@/components/PublicPages";
import { useAuth } from "@/hooks/use-auth";
import { OfflineHome } from "@/components/OfflineHome";
import { hasCachedSession, isOffline } from "@/lib/session-cache";
import { listPublicBooks } from "@/lib/public-books.functions";
import { hasAuthCookie } from "@/lib/auth-cookie.functions";

const AppHome = lazy(() => import("@/components/AppHome"));

// نبدأ تنزيل شانك الرئيسية بدري (مع الهايدريشن) بدل ما نستنى الهايدريشن يخلص
// الأول — ده بيوفر رحلة شبكة كاملة على الموبايل.
if (typeof window !== "undefined") void import("@/components/AppHome");

/** هيكل خفيف بيظهر فورًا (من غير JS) بدل الشاشة الفاضية لحد ما الرئيسية تجهز. */
function HomeSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-8 pt-6" dir="rtl" aria-hidden="true">
      <div className="h-12 w-full animate-pulse rounded-xl bg-muted/70" />
      <div className="mt-4 h-[150px] w-full animate-pulse rounded-2xl bg-muted/60" />
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[114px] animate-pulse rounded-2xl bg-muted/60" />
        ))}
      </div>
      <div className="mt-4 grid grid-cols-4 gap-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="mx-auto size-14 animate-pulse rounded-full bg-muted/60" />
        ))}
      </div>
    </div>
  );
}

const SITE = "https://www.mansitk.workers.dev";
const COVER = `${SITE}/og-image.png`;

export const Route = createFileRoute("/")({
  loader: async () => {
    const [books, hasSession] = await Promise.all([
      listPublicBooks().catch(() => []),
      hasAuthCookie().catch(() => false),
    ]);
    return { books: books.slice(0, 8), hasSession };
  },
  head: () => ({
    meta: [
      { title: "منصتك — منصة عمر وعلاء ومنصة علاء | مذكرات وكتب PDF بكالوريا" },
      {
        name: "description",
        content:
          "منصتك (منصة عمر وعلاء — منصة علاء التعليمية — Mansitk): مكتبة مذكرات وكتب PDF وفيديوهات شرح لطلاب البكالوريا والثانوية العامة في مصر. التصفح مجاني والتحميل والقراءة بحساب مجاني.",
      },
      { property: "og:title", content: "منصتك | مكتبة مذكرات وكتب بكالوريا وثانوية" },
      {
        property: "og:description",
        content: "مذكرات وكتب PDF وفيديوهات شرح لطلاب البكالوريا والثانوية العامة في مصر.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE}/` },
      { property: "og:image", content: COVER },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: COVER },
    ],
    links: [{ rel: "canonical", href: `${SITE}/` }],
  }),
  component: HomeRoute,
});

function HomeRoute() {
  const { books, hasSession } = Route.useLoaderData();
  const { user, loading } = useAuth();
  // أوفلاين: منستناش الشبكة خالص — بنعرض آخر كتاب/المحفوظات على طول
  if (isOffline() && hasCachedSession() && !user) return <OfflineHome />;
  // مسجّل من قبل (كوكي الفلاج موجود) ولسه بنتأكد من الجلسة: نرسم الهيكل على طول
  // بدل ما نرسم الصفحة العامة ونستبدلها بعد الهايدريشن.
  if (hasSession && loading && !user) return <HomeSkeleton />;
  if (user) {
    return (
      <Suspense fallback={<HomeSkeleton />}>
        <AppHome initialBooks={books} />
      </Suspense>
    );
  }
  return <PublicHome initialBooks={books} />;
}
