// قايمة عامة بكل ملفات المكتبة مع لينكاتها الدائمة — للاستخدام في بناء ليستات المشاركة.
import { createFileRoute } from "@tanstack/react-router";

const SITE = "https://www.mansitk.workers.dev";

export const Route = createFileRoute("/api/books-list")({
  server: {
    handlers: {
      GET: async () => {
        try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const rows: any[] = [];
        const pageSize = 1000;
        for (let from = 0; ; from += pageSize) {
          const { data, error } = await supabaseAdmin
            .from("books")
            .select("slug, title, subject, grade, section, term, material_type, pages")
            .order("view_count", { ascending: false })
            .order("created_at", { ascending: false })
            .range(from, from + pageSize - 1);
          if (error) return Response.json({ error: error.message }, { status: 500 });
          const batch = data ?? [];
          rows.push(...batch);
          if (batch.length < pageSize) break;
        }

        const books = rows.map((b) => ({
          title: b.title,
          subject: b.subject,
          grade: b.grade,
          section: b.section,
          term: b.term,
          material_type: b.material_type ?? "كتاب",
          pages: b.pages,
          url: `${SITE}/b/${b.slug}`,
          file_url: `${SITE}/api/book-file/${b.slug}`,
        }));

        return Response.json({ count: books.length, books });
        } catch (e: any) {
          console.error("books-list failed", e);
          return Response.json({ error: String(e?.message ?? e) }, { status: 500 });
        }
      },
    },
  },
});
