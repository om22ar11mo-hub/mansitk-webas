// رفع مرفقات المساعد الذكي من غير ما المتصفح يكلّم R2 مباشرة.
// ليه؟ لأن بكت R2 مسموح له GET/HEAD بس من دومين الموقع، فأي PUT من المتصفح
// بيقع على CORS. هنا الـ Worker بيستقبل الملف ويحوّله لـ R2 بنفسه.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { AwsClient } from "aws4fetch";
import { assertOwnAiKey } from "@/lib/r2-keys";

const MAX_BYTES = 25 * 1024 * 1024;

export const Route = createFileRoute("/api/ai-upload")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
        const accountId = process.env.R2_ACCOUNT_ID;
        const accessKeyId = process.env.R2_ACCESS_KEY_ID;
        const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
        const bucket = process.env.R2_BUCKET || "books";

        const authHeader = request.headers.get("authorization") || "";
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
        const key = request.headers.get("x-file-key") || "";

        if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !token) {
          return Response.json({ error: "غير مصرح" }, { status: 401 });
        }
        if (!accountId || !accessKeyId || !secretAccessKey) {
          return Response.json({ error: "إعدادات التخزين ناقصة" }, { status: 500 });
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: userData } = await supabase.auth.getUser(token);
        const userId = userData?.user?.id;
        if (!userId) return Response.json({ error: "غير مصرح" }, { status: 401 });
        try {
          assertOwnAiKey(key, userId);
        } catch {
          return Response.json({ error: "مسار غير مسموح" }, { status: 403 });
        }

        const body = await request.arrayBuffer();
        if (body.byteLength === 0) return Response.json({ error: "ملف فاضي" }, { status: 400 });
        if (body.byteLength > MAX_BYTES) {
          return Response.json({ error: "الملف أكبر من ٢٥ ميجا" }, { status: 413 });
        }

        const encodedKey = key
          .split("/")
          .map((seg) => encodeURIComponent(seg))
          .join("/");
        const endpoint = (
          process.env.R2_ENDPOINT || `https://${accountId}.r2.cloudflarestorage.com`
        ).replace(/\/+$/, "");
        const url = `${endpoint}/${bucket}/${encodedKey}`;

        const aws = new AwsClient({
          accessKeyId,
          secretAccessKey,
          service: "s3",
          region: "auto",
        });

        // النوع مش بيتاخد من المستخدم زي ما هو: قايمة مسموحة بس، وأي حاجة
        // تانية بتتخزن كـapplication/octet-stream عشان ما تتنفذش في المتصفح.
        const ALLOWED_TYPES = new Set([
          "application/pdf",
          "image/jpeg",
          "image/png",
          "image/webp",
          "image/gif",
          "text/plain",
        ]);
        const requested = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        const contentType = ALLOWED_TYPES.has(requested) ? requested : "application/octet-stream";
        const res = await aws.fetch(url, {
          method: "PUT",
          headers: { "Content-Type": contentType },
          body,
        });

        if (!res.ok) {
          return Response.json({ error: `فشل الرفع (${res.status})` }, { status: 502 });
        }
        return Response.json({ ok: true, key });
      },
    },
  },
});
