// مساعد النبات: تحليل صورة نبتة بموديل رؤية حقيقي (Gemini) وترجيع نتيجة منظمة.
// الصورة بتوصل مدمجة (base64) وبتتبعت للموديل وخلاص — مش بتتخزن في أي مكان.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { signKey } from "@/lib/ai-keys";

type Body = { image?: string; note?: string };

const MODELS = ["gemini-3-flash-preview", "gemini-flash-lite-latest"];

const SYSTEM = `أنت خبير زراعة مصري بترد على طالب. بتفكر الأول وبعدين ترد — مش بتطلع كلام عام.

طريقة الشغل:
1. حدد النبتة وحالتها من الصورة و/أو الوصف. اربط كل علامة شايفها أو موصوفة بسببها المحتمل (مثال: اصفرار الأوراق السفلية مع ري كتير = زيادة ري ومشكلة جذور؛ بقع بنية دايرية = فطري؛ أطراف محروقة = ملوحة أو شمس مباشرة).
2. افهم الطالب عايز إيه من سؤاله: تشخيص؟ علاج؟ عناية؟ ورد على المطلوب ده بالتحديد.
3. لو المعلومات مش كفاية لتشخيص محدد (مش عارف نوع الري ولا الإضاءة ولا مكان النبتة)، اسأل سؤال أو اتنين محددين جدًا في need_info، وبلاش تخمّن. لو كفاية، سيب need_info فاضية.
4. الرد يبقى للنبتة دي بالظبط: likely_cause (السبب الأرجح) + action (خطوة عملية واحدة يعملها النهارده) + follow_up (يعمل إيه ومتى يشوف نتيجة). ممنوع كلام عام يصلح لأي نبتة زي «اهتم بالري والضوء».
5. ممنوع تذكر أي موديل أو ذكاء اصطناعي أو إن التحليل آلي. اتكلم كخبير بيشوف النبتة.
6. النصايح بالعربي المصري، عملية ومختصرة.
7. لو الصورة مش نبتة خالص: not_plant=true واكتب في summary إن الصورة مش نبتة واطلب صورة أو وصف للنبتة.
8. رجّع JSON بس بالشكل:
{"not_plant":bool,"confidence":0..1,"species":"","species_en":"","healthy":bool,"need_info":["سؤال محدد"],"likely_cause":"","action":"","follow_up":"","issues":[{"name":"","sign":"","fix":""}],"care":{"water":"","fertilizer":"","light":"","air":""},"summary":""}`;

export const Route = createFileRoute("/api/plant-analyze")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
        const authHeader = request.headers.get("authorization") || "";
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
        if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !token) {
          return Response.json({ error: "غير مصرح" }, { status: 401 });
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: userData } = await supabase.auth.getUser(token);
        const userId = userData?.user?.id;
        if (!userId) return Response.json({ error: "غير مصرح" }, { status: 401 });

        let body: Body;
        try {
          body = (await request.json()) as Body;
        } catch {
          return Response.json({ error: "طلب غير صالح" }, { status: 400 });
        }
        const note = (body.note || "").trim().slice(0, 800);
        const match = (body.image || "").match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!match && !note) return Response.json({ error: "محتاج صورة أو وصف للنبتة" }, { status: 400 });
        const mime = match ? match[1] : "";
        const b64 = match ? match[2] : "";
        if (b64.length > 8_000_000) return Response.json({ error: "الصورة كبيرة أوي" }, { status: 413 });

        const key = signKey();
        if (!key) return Response.json({ error: "مفتاح التحليل مش متظبط" }, { status: 500 });

        let text = "";
        for (const model of MODELS) {
          try {
            const res = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  system_instruction: { parts: [{ text: SYSTEM }] },
                  contents: [
                    {
                      role: "user",
                      parts: [
                        {
                          text: note
                            ? `وصف الطالب للنبتة: ${note}\n${b64 ? "وفيه صورة مرفقة كمان — استخدم الاتنين." : "مفيش صورة، اعتمد على الوصف."}\nحلّل ورجّع JSON بس.`
                            : "حلّل الصورة دي ورجّع JSON بس.",
                        },
                        ...(b64 ? [{ inline_data: { mime_type: mime, data: b64 } }] : []),
                      ],
                    },
                  ],
                  generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
                }),
              }
            );
            if (!res.ok) continue;
            const j: any = await res.json();
            const t = j?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join("") || "";
            if (t.trim()) {
              text = t;
              break;
            }
          } catch {
            /* بنجرب الموديل اللي بعده */
          }
        }
        if (!text) return Response.json({ error: "تعذّر تحليل الصورة، جرّب تاني" }, { status: 502 });

        let parsed: any = null;
        try {
          parsed = JSON.parse(text.replace(/^```json\s*/i, "").replace(/```$/, "").trim());
        } catch {
          return Response.json({ error: "التحليل رجع بصيغة غير مفهومة، جرّب تاني" }, { status: 502 });
        }

        const result = {
          notPlant: Boolean(parsed.not_plant),
          confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
          species: String(parsed.species || "").slice(0, 120),
          speciesEn: String(parsed.species_en || "").slice(0, 120),
          healthy: Boolean(parsed.healthy),
          issues: Array.isArray(parsed.issues)
            ? parsed.issues.slice(0, 5).map((i: any) => ({
                name: String(i?.name || "").slice(0, 120),
                sign: String(i?.sign || "").slice(0, 200),
                fix: String(i?.fix || "").slice(0, 300),
              }))
            : [],
          care: {
            water: String(parsed?.care?.water || "").slice(0, 200),
            fertilizer: String(parsed?.care?.fertilizer || "").slice(0, 200),
            light: String(parsed?.care?.light || "").slice(0, 200),
            air: String(parsed?.care?.air || "").slice(0, 200),
          },
          summary: String(parsed.summary || "").slice(0, 600),
          needInfo: Array.isArray(parsed.need_info)
            ? parsed.need_info.slice(0, 2).map((q: any) => String(q || "").slice(0, 140)).filter(Boolean)
            : [],
          likelyCause: String(parsed.likely_cause || "").slice(0, 300),
          action: String(parsed.action || "").slice(0, 300),
          followUp: String(parsed.follow_up || "").slice(0, 200),
        };

        // بنحفظ نص التحليل بس (من غير صورة) في «ملفاتي»
        let savedId: string | null = null;
        if (!result.notPlant && result.confidence >= 0.4) {
          const { data: saved } = await supabase
            .from("plant_analyses")
            .insert({
              user_id: userId,
              species: result.species || null,
              healthy: result.healthy,
              not_plant: result.notPlant,
              summary: result.summary || null,
              payload: result,
            })
            .select("id")
            .maybeSingle();
          savedId = saved?.id ?? null;
        }

        return Response.json({ ...result, id: savedId });
      },
    },
  },
});
