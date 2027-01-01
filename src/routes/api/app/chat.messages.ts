// رسائل قناة دردشة: GET/POST /api/app/chat/messages
// GET  ?subject=<اسم المادة أو general>&limit=50&before=<ISO>
// POST { subject: <اسم المادة أو null>, text: "..." }
// محتاج Authorization: Bearer <access_token>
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

export const Route = createFileRoute("/api/app/chat/messages")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),

      GET: async ({ request }: { request: Request }) => {
        const { userFromRequest } = await import("./chat.channels");
        const user = await userFromRequest(request);
        if (!user) return json({ error: "unauthorized" }, 401);

        const url = new URL(request.url);
        const raw = (url.searchParams.get("subject") || "").trim();
        const subject = !raw || raw === "general" ? null : raw;
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50), 1), 100);
        const before = url.searchParams.get("before");

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // لازم المادة تكون من مواد الطالب
        if (subject) {
          const { data: mine } = await supabaseAdmin
            .from("study_subjects")
            .select("subject")
            .eq("user_id", user.id)
            .eq("subject", subject)
            .limit(1)
            .maybeSingle();
          if (!mine) return json({ error: "forbidden_channel" }, 403);
        }

        let query = supabaseAdmin
          .from("chat_messages")
          .select("id, user_id, name, text, subject, created_at")
          .order("created_at", { ascending: false })
          .limit(limit);
        query = subject ? query.eq("subject", subject) : query.is("subject", null);
        if (before) query = query.lt("created_at", before);

        const { data, error } = await query;
        if (error) return json({ error: "server_error" }, 500);

        const messages = (data ?? []).slice().reverse().map((m) => ({
          id: m.id,
          user_id: m.user_id,
          name: m.name,
          text: m.text,
          subject: m.subject ?? null,
          created_at: m.created_at,
        }));
        return json({ subject, realtime: subject ? `chat:${subject}` : "chat:general", messages });
      },

      POST: async ({ request }: { request: Request }) => {
        const { userFromRequest } = await import("./chat.channels");
        const user = await userFromRequest(request);
        if (!user) return json({ error: "unauthorized" }, 401);

        let body: { subject?: string | null; text?: string } = {};
        try {
          body = (await request.json()) as { subject?: string | null; text?: string };
        } catch {
          return json({ error: "bad_request" }, 400);
        }
        const text = String(body.text ?? "").trim().slice(0, 1000);
        if (!text) return json({ error: "empty_text" }, 400);
        const raw = String(body.subject ?? "").trim();
        const subject = !raw || raw === "general" ? null : raw;

        const { allowRequest, clientIp } = await import("@/lib/rate-limit.server");
        if (!(await allowRequest(`chat:post:${user.id}`, 20, 60))) return json({ error: "rate_limited" }, 429);

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        if (subject) {
          const { data: mine } = await supabaseAdmin
            .from("study_subjects")
            .select("subject")
            .eq("user_id", user.id)
            .eq("subject", subject)
            .limit(1)
            .maybeSingle();
          if (!mine) return json({ error: "forbidden_channel" }, 403);
        }

        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("name, banned")
          .eq("id", user.id)
          .maybeSingle();
        if (profile?.banned) return json({ error: "banned" }, 403);

        const { data: inserted, error } = await supabaseAdmin
          .from("chat_messages")
          .insert({
            user_id: user.id,
            name: (profile?.name as string | null) || "طالب",
            text,
            subject,
          })
          .select("id, user_id, name, text, subject, created_at")
          .maybeSingle();
        if (error) {
          console.error("chat post failed", error.message, clientIp(request));
          return json({ error: "server_error" }, 500);
        }
        return json({ ok: true, message: inserted });
      },
    },
  },
});
