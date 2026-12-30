// تذكرة تنزيل ملف كتاب لتطبيق الموبايل (React Native).
// POST /api/app/book-file-ticket  —  Authorization: Bearer <supabase access token>
// Body: { slug }  →  { t, exp }
// نفس منطق الموقع: التوكن لازم يبقى بتاع مستخدم مسجّل، والتذكرة بتتوقّع
// بنفس createFileTicket وصلاحيتها ١٠ دقايق. ملف الكتاب نفسه فاضل private،
// والتطبيق بينزّله من نفس لينك الموقع: /api/book-file/<slug>?t=<t>&exp=<exp>
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

// نفس قاعدة الموقع: الـslug حروف وأرقام بس.
const SLUG_RE = /^[a-z0-9]{6,32}$/i;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS },
  });
}

export const Route = createFileRoute("/api/app/book-file-ticket")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),

      POST: async ({ request }: { request: Request }) => {
        try {
          const SUPABASE_URL = process.env.SUPABASE_URL;
          const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;

          const authHeader = request.headers.get("authorization") || "";
          const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
          if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !token) {
            return json({ error: "غير مصرح" }, 401);
          }
          // نفس شرط الموقع: توكن JWT عادي بثلاث أجزاء.
          if (token.split(".").length !== 3) return json({ error: "غير مصرح" }, 401);

          const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
            global: { headers: { Authorization: `Bearer ${token}` } },
            auth: { persistSession: false, autoRefreshToken: false },
          });

          const { data: claimData, error: claimError } = await supabase.auth.getClaims(token);
          const userId = claimData?.claims?.sub;
          if (claimError || !userId) return json({ error: "غير مصرح" }, 401);

          let body: { slug?: unknown } = {};
          try {
            body = (await request.json()) as { slug?: unknown };
          } catch {
            return json({ error: "جسم الطلب لازم يكون JSON" }, 400);
          }

          const slug = typeof body.slug === "string" ? body.slug.trim() : "";
          if (!slug || slug.includes("..") || !SLUG_RE.test(slug)) {
            return json({ error: "slug غير صالح" }, 400);
          }

          const { createFileTicket } = await import("@/lib/file-ticket.server");
          const { t, exp } = createFileTicket(slug);
          return json({ t, exp });
        } catch (e: any) {
          console.error("app book-file-ticket failed", e);
          return json({ error: String(e?.message ?? e) }, 500);
        }
      },
    },
  },
});
