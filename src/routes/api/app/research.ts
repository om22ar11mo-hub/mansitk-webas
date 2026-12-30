// قايمة الأبحاث لتطبيق الموبايل — نفس مصدر صفحة /research بالظبط:
// listPublicBooks() ونفلتر material_type === "أبحاث".
// GET /api/app/research  (مفتوح، مفيش توكن — نفس اللي الزائر بيشوفه في الصفحة)
import { createFileRoute } from "@tanstack/react-router";

const SITE = "https://www.mansitk.workers.dev";
const RESEARCH_TYPE = "أبحاث";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      ...CORS,
    },
  });
}

export const Route = createFileRoute("/api/app/research")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      GET: async () => {
        try {
          const { listPublicBooks } = await import("@/lib/public-books.functions");
          const books = await listPublicBooks();
          const items = (books as { material_type?: string }[])
            .filter((b) => b.material_type === RESEARCH_TYPE)
            .map((b: any) => ({
              title: b.title,
              subject: b.subject,
              grade: b.grade ?? null,
              pages: b.pages ?? null,
              note: b.note ?? null,
              url: `${SITE}/b/${b.slug}`,
              file: `${SITE}/api/book-file/${b.slug}`,
              slug: b.slug,
            }));
          return json({ count: items.length, items });
        } catch (e: any) {
          console.error("app research failed", e);
          return json({ error: String(e?.message ?? e) }, 500);
        }
      },
    },
  },
});
