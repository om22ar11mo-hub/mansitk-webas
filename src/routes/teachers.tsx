// صفحة المدرسين العامة: بتترندر على السيرفر عشان أسماء المدرسين تتلاقى في
// البحث، وللمسجّل بتعرض نسخة التطبيق زي الأول.
import { createFileRoute, Link } from "@tanstack/react-router";
import { Suspense, lazy } from "react";
import { listPublicTeachers } from "@/lib/teachers.functions";
import { useAuth } from "@/hooks/use-auth";

const AppTeachers = lazy(() => import("@/components/AppTeachers"));

const SITE = "https://www.mansitk.workers.dev";

export const Route = createFileRoute("/teachers")({
  loader: async () => {
    try {
      const teachers = await listPublicTeachers();
      return { teachers };
    } catch {
      return { teachers: [] };
    }
  },
  head: () => ({
    meta: [
      { title: "المدرسون والمشرفون — منصة عمر وعلاء | منصتك" },
      {
        name: "description",
        content:
          "قائمة مدرسي منصتك على منصة عمر وعلاء: عربي، رياضيات، كيمياء، فيزياء، أحياء، إنجليزي، تاريخ وجغرافيا — لكل مدرس صفحة فيها فيديوهات الشرح وملفاته.",
      },
      { property: "og:title", content: "المدرسون والمشرفون | منصتك" },
      { property: "og:description", content: "مدرسو منصتك وموادهم وفيديوهات الشرح." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE}/teachers` },
      { property: "og:image", content: `${SITE}/og-image.png` },
    ],
    links: [{ rel: "canonical", href: `${SITE}/teachers` }],
  }),
  component: TeachersRoute,
});

function TeachersRoute() {
  const { teachers } = Route.useLoaderData() as {
    teachers: { id: string; slug: string; name: string; subject: string; videoCount: number; icon: string | null }[];
  };
  const { user } = useAuth();
  if (user) {
    return (
      <Suspense fallback={null}>
        <AppTeachers />
      </Suspense>
    );
  }

  return (
    <div dir="rtl" className="mtk-public min-h-screen bg-background px-4 pb-12 pt-6">
      <div className="mx-auto max-w-3xl">
        <nav className="text-[11px] text-muted-foreground">
          <Link to="/" className="underline">
            منصتك
          </Link>
          <span> / المدرسون</span>
        </nav>
        <h1 className="mt-3 text-xl font-extrabold">المدرسون والمشرفون على منصتك</h1>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          {teachers.length} مدرس ومشرف على منصة عمر وعلاء، لكل واحد صفحة فيها فيديوهات الشرح
          والمراجعات وملفاته. اختار مدرسك وشوف اللي عنده.
        </p>
        <div className="mt-4">
          <Link
            to="/auth"
            search={{ mode: "signup" } as never}
            className="inline-block rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground"
          >
            اعمل حساب مجاني
          </Link>
        </div>

        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          {teachers.map((t) => (
            <Link
              key={t.id}
              to="/teacher/$slug"
              params={{ slug: t.slug }}
              className="flex items-center gap-3 rounded-2xl bg-card px-4 py-3 shadow-card"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/20 text-lg font-extrabold text-primary">
                {t.icon?.trim() || t.name.replace(/^مستر\s*/, "").trim().slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{t.name}</span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {[t.subject, t.videoCount > 0 ? `${t.videoCount} فيديو` : null].filter(Boolean).join(" · ")}
                </span>
              </span>
            </Link>
          ))}
        </div>

        {teachers.length === 0 && (
          <p className="py-10 text-center text-xs text-muted-foreground">بنحمّل قائمة المدرسين…</p>
        )}
      </div>
    </div>
  );
}
