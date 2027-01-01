// حالة المنصة والمفاتيح: قراءة env بس — مفيش أي نداء AI ولا استهلاك.
// بيرجّع أعداد المفاتيح المتاحة في كل مسار، ولا قيمة مفتاح واحد بتظهر هنا.
import { createFileRoute } from "@tanstack/react-router";
import { hasGroqKey, hasLegacyKey, keyCounts } from "@/lib/ai-keys";
import { newKeyCounts } from "@/lib/ai/provider.server";
import { BUILD_VERSION, SIGN_IMAGE_COUNT } from "@/lib/build-version";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const keys = keyCounts();
        const body = {
          ok: true,
          version: BUILD_VERSION,
          signImages: SIGN_IMAGE_COUNT,
          keys: {
            assistant: keys.assistant,
            analysis: keys.analysis,
            moderation: keys.moderation,
            sign: keys.sign,
            legacy: hasLegacyKey(),
            groq: hasGroqKey(),
            // أماكن مفاتيح الشغل الجديد (المواد والزميل) — أعداد بس
            ...newKeyCounts(),
          },
        };
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        });
      },
    },
  },
});
