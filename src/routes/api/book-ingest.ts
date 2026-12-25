// أداة داخلية (محمية بسر الـcron): بتاخد نص صفحات من كتاب في المكتبة،
// والموديل يستخرج منها الأسئلة الموجودة فعلًا في الكتاب (مش يولّد أسئلة جديدة)،
// وبنحفظها في book_questions مع رقم الصفحة عشان كل سؤال يبقى ليه مصدر.
import { createFileRoute } from "@tanstack/react-router";
import { analysisKey } from "@/lib/ai-keys";

type PageIn = { n: number; text: string };
type Body = {
  bookId?: string;
  bookTitle?: string;
  subject?: string;
  grade?: string;
  unit?: string;
  pages?: PageIn[];
};

const SYSTEM = `أنت بتستخرج أسئلة موجودة فعلًا في كتاب مدرسي مصري.
ممنوع تأليف سؤال من عندك: لازم السؤال يكون مكتوب في النص اللي جالك.
لو النص مفيهوش أسئلة اختيار من متعدد، رجّع [].
رجّع JSON فقط بالشكل:
[{"q":"نص السؤال كما في الكتاب","choices":["أ","ب","ج","د"],"answer":0,"page":12,"why":"سطر قصير يوضح الفكرة"}]
قواعد: ٤ اختيارات كاملة من غير فراغات، answer رقم الاختيار الصح (0-3)، page رقم الصفحة اللي السؤال فيها من اللي جالك، ومن غير أي كلام زيادة.`;

export const Route = createFileRoute("/api/book-ingest")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const secret = process.env.CRON_SECRET ?? "";
        if (!secret || request.headers.get("x-cron-secret") !== secret) {
          return new Response("forbidden", { status: 403 });
        }
        let body: Body = {};
        try {
          body = (await request.json()) as Body;
        } catch {
          return Response.json({ error: "bad body" }, { status: 400 });
        }
        const pages = (body.pages ?? []).filter((p) => p && p.text && p.text.trim().length > 80);
        if (!pages.length) return Response.json({ inserted: 0, note: "no pages" });
        const key = analysisKey();
        if (!key) return Response.json({ error: "no key" }, { status: 503 });

        const text = pages
          .map((p) => `=== صفحة ${p.n} ===\n${p.text.slice(0, 2600)}`)
          .join("\n\n")
          .slice(0, 24000);

        const prompt = `${SYSTEM}\n\nالكتاب: ${body.bookTitle || ""}\nالمادة: ${body.subject || ""}\nالصف: ${body.grade || ""}\nالوحدة: ${body.unit || ""}\n\nالنص:\n${text}`;

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${key}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
            }),
          },
        );
        if (!res.ok) return Response.json({ error: "model failed" }, { status: 502 });
        const data = (await res.json()) as any;
        const raw =
          data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join("") || "";
        const start = raw.indexOf("[");
        const end = raw.lastIndexOf("]");
        if (start < 0 || end <= start) return Response.json({ inserted: 0, note: "no json" });

        let items: any[] = [];
        try {
          items = JSON.parse(raw.slice(start, end + 1)) as any[];
        } catch {
          return Response.json({ inserted: 0, note: "bad json" });
        }

        const rows: Record<string, unknown>[] = [];
        for (const it of items) {
          const q = String(it?.q || "").trim();
          const rawChoices: string[] = Array.isArray(it?.choices)
            ? it.choices.slice(0, 4).map((c: any) => String(c ?? "").trim())
            : [];
          const rawAnswer = Number(it?.answer);
          const kept: { text: string; wasAnswer: boolean }[] = [];
          rawChoices.forEach((t, i) => {
            if (t) kept.push({ text: t.slice(0, 200), wasAnswer: i === rawAnswer });
          });
          const uniq = kept.filter((c, i) => kept.findIndex((x) => x.text === c.text) === i);
          const answer = uniq.findIndex((c) => c.wasAnswer);
          // نرفض أي نص فيه حروف تالفة من استخراج PDF (رموز غريبة بدل العربي)
          const broken = (t: string) => {
            const bad = (t.match(/[·¦®¬§©«»\u202a-\u202e\u00c0-\u00ff]/g) || []).length;
            return bad > Math.max(1, t.length * 0.01);
          };
          if (!q || uniq.length < 3 || answer < 0) continue;
          if (broken(q) || uniq.some((c) => broken(c.text))) continue;
          rows.push({
            book_id: body.bookId || null,
            book_title: (body.bookTitle || "كتاب").slice(0, 200),
            subject: body.subject || null,
            grade: body.grade || null,
            unit: body.unit || null,
            page: Number(it?.page) || null,
            question: q.slice(0, 600),
            choices: uniq.map((c) => c.text),
            answer,
            why: String(it?.why || "").slice(0, 300),
          });
        }
        if (!rows.length) return Response.json({ inserted: 0, note: "no valid rows" });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.from("book_questions").insert(rows);
        if (error) return Response.json({ error: error.message }, { status: 500 });
        return Response.json({ inserted: rows.length });
      },
    },
  },
});
