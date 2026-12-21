// فهرس سايت ماب: بيشاور على أجزاء أصغر (جوجل كان بيرفض الملف الكبير).
import { createFileRoute } from "@tanstack/react-router";
import { BASE_URL, bookEntries, bookFileCount, pageEntries, teacherEntries } from "@/lib/sitemap-entries";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const [books, teachers] = await Promise.all([bookEntries(), teacherEntries()]);
        const pages = await pageEntries();
        const children = [
          `${BASE_URL}/sitemap-pages.xml`,
          `${BASE_URL}/sitemap-teachers.xml`,
          ...Array.from({ length: bookFileCount(books) }, (_, i) => `${BASE_URL}/sitemap-books-${i + 1}.xml`),
        ];
        // لو الأجزاء فاضية لأي سبب، منرجّع ملف واحد بالكل عشان مايفضلش فاضي
        const hasChildren = pages.length + teachers.length + books.length > 0;
        if (!hasChildren) {
          return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>`, {
            headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=600" },
          });
        }
        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...children.map((u) => `  <sitemap>\n    <loc>${u}</loc>\n  </sitemap>`),
          `</sitemapindex>`,
        ].join("\n");
        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=600, s-maxage=600",
          },
        });
      },
    },
  },
});
