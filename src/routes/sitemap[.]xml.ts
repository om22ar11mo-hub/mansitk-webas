import { createFileRoute } from "@tanstack/react-router";

const BASE_URL = "https://www.mansitk.workers.dev";

interface SitemapEntry {
  path: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        // كل صفحات الكتب العامة بتتضاف للسايت ماب عشان تظهر في نتائج البحث
        let bookEntries: SitemapEntry[] = [];
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data } = await supabaseAdmin
            .from("books")
            .select("slug, created_at")
            .not("slug", "is", null)
            .order("view_count", { ascending: false })
            .limit(2000);
          bookEntries = (data ?? [])
            .filter((b: { slug?: string | null }) => Boolean(b.slug))
            .map((b: { slug: string }) => ({
              path: `/b/${b.slug}`,
              changefreq: "monthly" as const,
              priority: "0.7",
            }));
        } catch {
          bookEntries = [];
        }

        // صفحات المواد والصفوف + الصفحات التجميعية
        let landingEntries: SitemapEntry[] = [];
        try {
          const { listPublicBooks } = await import("@/lib/public-books.functions");
          const { landingPairs } = await import("@/lib/seo-taxonomy");
          const books = await listPublicBooks();
          landingEntries = landingPairs(books).map((p) => ({
            path: `/library/${p.subject.slug}/${p.grade.slug}`,
            changefreq: "weekly" as const,
            priority: "0.8",
          }));
        } catch {
          landingEntries = [];
        }

        // صفحات المدرسين
        let teacherEntries: SitemapEntry[] = [];
        try {
          const { listPublicTeachers } = await import("@/lib/teachers.functions");
          const teachers = await listPublicTeachers();
          teacherEntries = teachers.map((t) => ({
            path: `/teacher/${encodeURIComponent(t.slug)}`,
            changefreq: "weekly" as const,
            priority: "0.6",
          }));
        } catch {
          teacherEntries = [];
        }

        const entries: SitemapEntry[] = [
          { path: "/", changefreq: "daily", priority: "1.0" },
          { path: "/library", changefreq: "daily", priority: "0.9" },
          { path: "/baccalaureate", changefreq: "daily", priority: "0.9" },
          { path: "/thanawya", changefreq: "daily", priority: "0.9" },
          { path: "/teachers", changefreq: "weekly", priority: "0.7" },
          ...teacherEntries,
          ...landingEntries,
          ...bookEntries,
          { path: "/auth", changefreq: "monthly", priority: "0.4" },
        ];

        const urls = entries.map((e) =>
          [
            `  <url>`,
            `    <loc>${BASE_URL}${e.path}</loc>`,
            e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
            e.priority ? `    <priority>${e.priority}</priority>` : null,
            `  </url>`,
          ]
            .filter(Boolean)
            .join("\n")
        );

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...urls,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600, s-maxage=3600",
          },
        });
      },
    },
  },
});
