// بناء روابط السايت ماب — مشترك بين ملف الفهرسة وملفات الأجزاء.
export type SitemapEntry = {
  path: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
};

export const BASE_URL = "https://www.mansitk.workers.dev";
export const BOOKS_PER_FILE = 260;

export function xmlFor(entries: SitemapEntry[]): string {
  const urls = entries.map((e) =>
    [
      `  <url>`,
      `    <loc>${BASE_URL}${e.path}</loc>`,
      e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
      e.priority ? `    <priority>${e.priority}</priority>` : null,
      `  </url>`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...urls,
    `</urlset>`,
  ].join("\n");
}

export function xmlResponse(xml: string): Response {
  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}

export async function bookEntries(): Promise<SitemapEntry[]> {
  try {
    const { listPublicBooks } = await import("@/lib/public-books.functions");
    const books = await listPublicBooks();
    return books
      .filter((b) => Boolean(b.slug))
      .map((b) => ({ path: `/b/${b.slug}`, changefreq: "monthly" as const, priority: "0.7" }));
  } catch {
    return [];
  }
}

export async function pageEntries(): Promise<SitemapEntry[]> {
  const entries: SitemapEntry[] = [
    { path: "/", changefreq: "daily", priority: "1.0" },
    { path: "/library", changefreq: "daily", priority: "0.9" },
    { path: "/research", changefreq: "weekly", priority: "0.8" },
    { path: "/baccalaureate", changefreq: "daily", priority: "0.9" },
    { path: "/thanawya", changefreq: "daily", priority: "0.9" },
    { path: "/teachers", changefreq: "weekly", priority: "0.7" },
  ];
  try {
    const { listPublicBooks } = await import("@/lib/public-books.functions");
    const { landingPairs } = await import("@/lib/seo-taxonomy");
    const pairs = landingPairs(await listPublicBooks());
    for (const p of pairs) {
      entries.push({ path: `/library/${p.subject.slug}/${p.grade.slug}`, changefreq: "weekly", priority: "0.8" });
    }
  } catch {
    /* من غير صفحات المواد لو الداتابيز وقعت */
  }
  entries.push({ path: "/auth", changefreq: "monthly", priority: "0.4" });
  return entries;
}

export async function teacherEntries(): Promise<SitemapEntry[]> {
  try {
    const { listPublicTeachers } = await import("@/lib/teachers.functions");
    const teachers = await listPublicTeachers();
    return teachers.map((t) => ({
      path: `/teacher/${encodeURIComponent(t.slug)}`,
      changefreq: "weekly" as const,
      priority: "0.6",
    }));
  } catch {
    return [];
  }
}

export function bookFileCount(books: SitemapEntry[]): number {
  return Math.max(1, Math.ceil(books.length / BOOKS_PER_FILE));
}
