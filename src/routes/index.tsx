// الصفحة الرئيسية: نسخة عامة كاملة (SSR) للزائر وجوجل، ونسخة التطبيق للمسجّل.
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy } from "react";
import { PublicHome } from "@/components/PublicPages";
import { useAuth } from "@/hooks/use-auth";
import { OfflineHome } from "@/components/OfflineHome";
import { hasCachedSession, isOffline } from "@/lib/session-cache";
import { listPublicBooks } from "@/lib/public-books.functions";

const AppHome = lazy(() => import("@/components/AppHome"));

const SITE = "https://www.mansitk.workers.dev";
const COVER = `${SITE}/og-image.png`;

export const Route = createFileRoute("/")({
  loader: async () => {
    try {
      const books = await listPublicBooks();
      return { books: books.slice(0, 8) };
    } catch {
      return { books: [] };
    }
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
  const { books } = Route.useLoaderData();
  const { user } = useAuth();
  // أوفلاين: منستناش الشبكة خالص — بنعرض آخر كتاب/المحفوظات على طول
  if (isOffline() && hasCachedSession() && !user) return <OfflineHome />;
  if (user) {
    return (
      <Suspense fallback={null}>
        <AppHome />
      </Suspense>
    );
  }
  return <PublicHome initialBooks={books} />;
}
