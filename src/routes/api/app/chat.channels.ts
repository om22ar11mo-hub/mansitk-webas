// قنوات الدردشة المتاحة للطالب: GET /api/app/chat/channels
// محتاج Authorization: Bearer <access_token>
// بيرجّع القناة العامة + قنوات مواد الطالب (من study_subjects)
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS },
  });
}

export async function userFromRequest(request: Request) {
  const auth = request.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}

export const Route = createFileRoute("/api/app/chat/channels")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      GET: async ({ request }: { request: Request }) => {
        const user = await userFromRequest(request);
        if (!user) return json({ error: "unauthorized" }, 401);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const { data: mine } = await supabaseAdmin
          .from("study_subjects")
          .select("subject")
          .eq("user_id", user.id);
        const subjects = Array.from(new Set((mine ?? []).map((r) => String(r.subject || "").trim()).filter(Boolean)));

        const { data: rows } = await supabaseAdmin
          .from("chat_messages")
          .select("subject, created_at")
          .order("created_at", { ascending: false })
          .limit(1000);
        const stats = new Map<string, { last_at: string; count: number }>();
        let generalCount = 0;
        let generalLast: string | null = null;
        for (const r of rows ?? []) {
          const key = (r.subject as string | null) ?? "";
          if (!key) {
            generalCount += 1;
            generalLast = generalLast ?? (r.created_at as string);
            continue;
          }
          if (!stats.has(key)) stats.set(key, { last_at: r.created_at as string, count: 0 });
          stats.get(key)!.count += 1;
        }

        return json({
          general: { key: null, name: "الدردشة العامة", realtime: "chat:general", count: generalCount, last_at: generalLast },
          channels: subjects.map((s) => ({
            key: s,
            name: s,
            realtime: `chat:${s}`,
            count: stats.get(s)?.count ?? 0,
            last_at: stats.get(s)?.last_at ?? null,
          })),
        });
      },
    },
  },
});
