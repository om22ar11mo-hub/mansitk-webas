// أبو العريف للتطبيق: POST /api/app/ai
// Body: { messages: [{ role: "user"|"assistant", content: string }], mode? }
// بيرجّع رد المساعد.
//
// مفيش أي منطق مكرر هنا: الراوت بيمرّر الطلب لـ/api/ai-stream نفسه بنفس توكن
// الطالب، فالمفاتيح تفضل على السيرفر (مش في الـAPK)، ونفس اختيار المفاتيح
// والـfallbacks ونفس قواعد المحتوى (الديانة، لغة المنهج، الصف…) بالحرف.
// ?format=json بيرجّع { reply } كامل، من غير ما يكون SSE.
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS },
  });
}

type Turn = { role?: string; content?: string };

export const Route = createFileRoute("/api/app/ai")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),

      POST: async ({ request }: { request: Request }) => {
        try {
          const authHeader = request.headers.get("authorization") || "";
          const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
          if (!token) return json({ error: "غير مصرح" }, 401);

          let body: { messages?: Turn[]; mode?: string } = {};
          try {
            body = (await request.json()) as { messages?: Turn[]; mode?: string };
          } catch {
            return json({ error: "جسم الطلب لازم يكون JSON" }, 400);
          }

          const turns = (body.messages ?? []).filter(
            (m) => typeof m?.content === "string" && m.content.trim(),
          );
          const last = turns[turns.length - 1];
          const message = (last?.content ?? "").trim().slice(0, 100_000);
          if (!message) return json({ error: "مفيش رسالة" }, 400);

          const history = turns.slice(0, -1).slice(-6).map((m) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: String(m.content).slice(0, 8000),
          }));

          // بننده هاندلر /api/ai-stream في نفس العملية — مش fetch على نفس الدومين
          // (Cloudflare بيمنع الـloopback على نفس الـzone برمز 1042).
          const aiModule: any = await import("../ai-stream");
          const handler = aiModule.Route?.options?.server?.handlers?.POST;
          if (!handler) return json({ error: "المساعد مش متاح" }, 503);

          const inner = new Request(new URL("/api/ai-stream", request.url).toString(), {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ message, history }),
          });
          const upstream: Response = await handler({ request: inner, params: {} });

          if (!upstream.ok && upstream.headers.get("content-type")?.includes("application/json")) {
            return new Response(upstream.body, {
              status: upstream.status,
              headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
            });
          }

          const wantsJson = new URL(request.url).searchParams.get("format") === "json";
          if (!wantsJson) {
            return new Response(upstream.body, {
              status: 200,
              headers: {
                "Content-Type": "text/event-stream; charset=utf-8",
                "Cache-Control": "no-store",
                "X-Accel-Buffering": "no",
                ...CORS,
              },
            });
          }

          // تجميع الـSSE في رد واحد
          const raw = await upstream.text();
          let reply = "";
          for (const line of raw.split("\n")) {
            const s = line.trim();
            if (!s.startsWith("data:")) continue;
            const payload = s.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const obj = JSON.parse(payload) as { text?: string; delta?: string; content?: string; error?: string };
              if (obj.error) return json({ error: obj.error }, 502);
              reply += obj.text ?? obj.delta ?? obj.content ?? "";
            } catch {
              // سطر مش JSON — بنتجاهله
            }
          }
          return json({ reply: reply.trim() });
        } catch (e: any) {
          console.error("app ai failed", e);
          return json({ error: String(e?.message ?? e) }, 500);
        }
      },
    },
  },
});
