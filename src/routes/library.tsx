// المكتبة: نسخة عامة كاملة (SSR) للزائر وجوجل، ونسخة التطبيق للمسجّل.
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy } from "react";
import { PublicLibrary } from "@/components/PublicPages";
import { LibraryFirstCards } from "@/components/LibraryFirstCards";
import { useAuth } from "@/hooks/use-auth";
import { OfflineHome } from "@/components/OfflineHome";
import { hasCachedSession, isOffline } from "@/lib/session-cache";
import { listPublicBooks } from "@/lib/public-books.functions";

const AppLibrary = lazy(() => import("@/components/AppLibrary"));

const SITE = "https://www.mansitk.workers.dev";

export const Route = createFileRoute("/library")({
  validateSearch: (search: Record<string, unknown>): { type?: string } => ({
    type: typeof search.type === "string" ? search.type : undefined,
  }),
  loader: async () => {
    try {
      const books = await listPublicBooks();
      return { books };
    } catch {
      return { books: [] };
    }
  },
  head: () => ({
    meta: [
      { title: "مكتبة الملفات — مذكرات وكتب PDF بكالوريا وثانوية | منصتك" },
      {
        name: "description",
        content:
          "كل مذكرات وكتب PDF للبكالوريا والثانوية العامة في مكان واحد على منصتك. تصفّح مجانًا، والتحميل والقراءة بحساب مجاني.",
      },
      { property: "og:title", content: "مكتبة الملفات | منصتك" },
      { property: "og:description", content: "مكتبة كتب ومذكرات PDF لطلاب البكالوريا والثانوية." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE}/library` },
      { property: "og:image", content: `${SITE}/og-image.png` },
    ],
    links: [{ rel: "canonical", href: `${SITE}/library` }],
  }),
  component: LibraryRoute,
});

function LibraryRoute() {
  const { books } = Route.useLoaderData();
  const { user } = useAuth();
  const { type } = Route.useSearch();
  if (isOffline() && hasCachedSession() && !user) return <OfflineHome />;
  if (user) {
    return (
      // الكروت الأولى بتترندر من السيرفر بنفس الحجم، والباقي بيكمّل بعد كده
      <Suspense fallback={<LibraryFirstCards books={books ?? []} />}>
        <AppLibrary initialType={type} initialBooks={books ?? []} />
      </Suspense>
    );
  }
  return <PublicLibrary initialBooks={books} />;
}
