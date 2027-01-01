// الصفحة الرئيسية: نسخة عامة كاملة (SSR) للزائر وجوجل، ونسخة التطبيق للمسجّل.
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy } from "react";
import { PublicHome } from "@/components/PublicPages";
import { useAuth } from "@/hooks/use-auth";
import { OfflineHome } from "@/components/OfflineHome";
import { hasCachedSession, isOffline } from "@/lib/session-cache";
import { listPublicBooks } from "@/lib/public-books.functions";
import { hasAuthCookie } from "@/lib/auth-cookie.functions";
import { LogoMark } from "@/components/LogoMark";

const AppHome = lazy(() => import("@/components/AppHome"));

// نبدأ تنزيل شانك الرئيسية بدري (مع الهايدريشن) بدل ما نستنى الهايدريشن يخلص
// الأول — ده بيوفر رحلة شبكة كاملة على الموبايل.
if (typeof window !== "undefined") void import("@/components/AppHome");

/** وقت التحميل: الشتلة لوحدها في نص الشاشة، بنفس خلفية شاشة البداية — مفيش
 *  أي بلوكات رمادية ولا هيكل جانبها، والصفحة بتظهر كاملة مرة واحدة بعدها. */
function HomeSkeleton() {
  return (
    <div className="grid min-h-screen place-items-center bg-[#FAF3E6]" aria-busy="true">
      <LogoMark animate colored className="w-[156px] max-w-[64vw]" />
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
  // إشارة إضافية من الجهاز نفسه: فيه جلسة محفوظة محليًا؟ (الكوكي مش دايمًا بتوصل للسيرفر)
  const localSession = typeof window !== "undefined" && hasCachedSession();
  // أوفلاين: منستناش الشبكة خالص — بنعرض آخر كتاب/المحفوظات على طول
  if (isOffline() && hasCachedSession() && !user) return <OfflineHome />;
  // مسجّل من قبل (كوكي الفلاج موجود) ولسه بنتأكد من الجلسة: نرسم الهيكل على طول
  // بدل ما نرسم الصفحة العامة ونستبدلها بعد الهايدريشن.
  if ((hasSession || localSession) && loading && !user) return <HomeSkeleton />;
  if (user) {
    return (
      <Suspense fallback={<HomeSkeleton />}>
        <AppHome initialBooks={books} />
      </Suspense>
    );
  }
  return <PublicHome initialBooks={books} />;
}
