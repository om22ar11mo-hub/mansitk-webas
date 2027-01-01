import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assistantKey } from "@/lib/ai-keys";

/**
 * مساعد الإدارة الذكي.
 *
 * قاعدة الخصوصية: اللي بيتبعت للموديل الخارجي مع كل سؤال هو إحصائيات مجمّعة بس.
 * أرقام التليفونات ونصوص رسائل الطلاب وتفاصيل طالب معيّن مابتخرجش غير لما المدير
 * يطلبها صريح، وساعتها الموديل بينادي دالة (tool call) بترجّع الجزء ده وقتها بس.
 */

const PHONE_RE = /(?:\+?20|0)?1[0-2]\d{8}/;

export type AdminContextRows = {
  students: Array<{ id: string; name: string | null; grade: string | null; city: string | null; created_at: string | null }>;
  books: Array<{ title: string | null; subject: string | null; download_count: number | null }>;
  courses: Array<{ title: string | null }>;
  activities: Array<{ user_id: string | null; event: string | null; detail: string | null; created_at: string | null }>;
  dms: Array<{ student_id: string | null; from_admin: boolean | null; text: string | null; read_at: string | null; created_at: string | null }>;
};

function topCounts(values: Array<string | null | undefined>, limit = 8) {
  const m = new Map<string, number>();
  for (const v of values) {
    const k = (v || "").trim() || "غير محدد";
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
}

/** إحصائيات مجمّعة فقط: مفيش أرقام تليفونات ولا نصوص رسائل ولا أسماء. */
export function buildAggregateContext(rows: AdminContextRows): string {
  const { students, books, courses, activities, dms } = rows;
  const unread = dms.filter((m) => !m.from_admin && !m.read_at);
  const aiUsage = activities.filter((a) => a.event === "ai_chat" || a.event === "ai_image");
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const newThisWeek = students.filter((s) => s.created_at && Date.parse(s.created_at) > weekAgo).length;

  const grades = topCounts(students.map((s) => s.grade), 12)
    .map(([k, v]) => `  - ${k}: ${v}`)
    .join("\n");
  const cities = topCounts(students.map((s) => s.city), 10)
    .map(([k, v]) => `  - ${k}: ${v}`)
    .join("\n");
  const subjects = topCounts(books.map((b) => b.subject), 10)
    .map(([k, v]) => `  - ${k}: ${v}`)
    .join("\n");
  const topBooks = [...books]
    .sort((a, b) => (b.download_count ?? 0) - (a.download_count ?? 0))
    .slice(0, 5)
    .map((b) => `  - ${b.title || "بدون عنوان"}: ${b.download_count ?? 0} تحميل`)
    .join("\n");

  return `إحصائيات مجمّعة لمنصة "منصتك" (مفيش هنا أرقام تليفونات ولا نصوص رسائل ولا أسماء طلاب):
- إجمالي الطلاب: ${students.length}
- طلاب جداد آخر 7 أيام: ${newThisWeek}
- توزيع الطلاب على الصفوف:
${grades || "  - لا يوجد"}
- توزيع الطلاب على المحافظات (أعلى ${Math.min(10, cities.split("\n").length)}):
${cities || "  - لا يوجد"}
- إجمالي الكتب: ${books.length} — توزيع المواد:
${subjects || "  - لا يوجد"}
- أكثر الكتب تحميلًا:
${topBooks || "  - لا يوجد"}
- إجمالي الكورسات: ${courses.length}
- رسائل طلاب واردة غير مقروءة: ${unread.length} (من غير نصوص)
- عمليات استخدام الذكاء الاصطناعي المسجلة (آخر سجل): ${aiUsage.length}`;
}

/** فحص أمان: هل النص اللي هيتبعت للموديل فيه أرقام تليفونات؟ */
export function contextAudit(context: string) {
  const phones = context.match(new RegExp(PHONE_RE.source, "g")) ?? [];
  return { chars: context.length, phones: phones.length };
}

const TOOL_SPECS = [
  {
    name: "search_students",
    description:
      "ترجّع بيانات طالب أو مجموعة طلاب بالاسم أو برقم التليفون (الاسم، رقم التليفون، الصف، المحافظة، تاريخ التسجيل). لازم المدير يحدّد اسم أو رقم بنفسه؛ من غير معرّف محدد الأداة بترفض. استخدمها فقط لما المدير يطلب أرقام تليفونات أو تفاصيل طالب معيّن.",
    props: { query: "string", limit: "integer" },
    required: ["query"],
  },
  {
    name: "recent_messages",
    description:
      "ترجّع نص رسائل طالب واحد بعينه (الاسم + نص الرسالة) بعد ما المدير يحدّد اسمه أو رقمه. من غير معرّف محدد الأداة بترفض. استخدمها فقط لما المدير يطلب نصوص رسائل طالب معيّن أو يسأل عن شكوى بالاسم.",
    props: { query: "string", limit: "integer", unreadOnly: "boolean" },
    required: ["query"],
  },
  {
    name: "student_activity",
    description:
      "ترجّع آخر نشاط واستخدام الذكاء الاصطناعي لطالب معيّن بالاسم. استخدمها فقط لما المدير يسأل عن نشاط طالب بعينه.",
    props: { query: "string", limit: "integer" },
    required: ["query"],
  },
] as const;

type SupabaseLike = {
  from: (table: string) => any;
};

/** المعرّف اللي المدير لازم يكتبه بنفسه قبل أي أداة بتلمس بيانات طالب. */
function studentIdentifier(args: Record<string, unknown>) {
  const raw = String(args["query"] ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  if (digits.length >= 4) return { kind: "phone" as const, value: digits };
  if (raw.replace(/\s/g, "").length >= 3) return { kind: "name" as const, value: raw };
  return null;
}

const NEEDS_ID =
  "مرفوض: لازم المدير يحدّد اسم طالب أو رقم تليفون بنفسه قبل ما أفتح بيانات طالب. مفيش سحب قوائم طلاب.";

async function runTool(
  supabase: SupabaseLike,
  name: string,
  args: Record<string, unknown>
): Promise<unknown> {
  const limit = Math.min(Number(args["limit"]) || 20, 50);

  // أي أداة بتلمس بيانات طالب لازم معرّف محدد — مفيش «هات آخر ٢٠ طالب».
  if (name === "search_students" || name === "recent_messages" || name === "student_activity") {
    if (!studentIdentifier(args)) return { error: NEEDS_ID, refused: true };
  }

  if (name === "search_students") {
    const query = String(args["query"] || "").trim();
    const digits = query.replace(/\D/g, "");
    let q = supabase
      .from("profiles")
      .select("id, name, phone, grade, city, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);
    q = digits.length >= 4 ? q.ilike("phone", `%${digits}%`) : q.ilike("name", `%${query}%`);
    const { data, error } = await q;
    if (error) return { error: error.message };
    return {
      students: (data ?? []).map((s: any) => ({
        name: s.name,
        phone: s.phone,
        grade: s.grade,
        city: s.city,
        joined: s.created_at?.slice(0, 10),
      })),
    };
  }

  if (name === "recent_messages") {
    const id = studentIdentifier(args);
    if (!id) return { error: NEEDS_ID, refused: true };
    const unreadOnly = args["unreadOnly"] === true;
    // نحدّد الطالب الأول (اسم أو رقم) وبعدها رسايله هو بس
    let people = supabase.from("profiles").select("id, name").limit(5);
    people = id.kind === "phone" ? people.ilike("phone", `%${id.value}%`) : people.ilike("name", `%${id.value}%`);
    const { data: found, error: findErr } = await people;
    if (findErr) return { error: findErr.message };
    const ids = (found ?? []).map((p: any) => p.id);
    if (!ids.length) return { messages: [], note: "مفيش طالب بالاسم أو الرقم ده" };
    const names = new Map<string, string>();
    for (const p of found ?? []) names.set(p.id, p.name || "طالب");

    let q = supabase
      .from("direct_messages")
      .select("student_id, text, read_at, from_admin, created_at")
      .eq("from_admin", false)
      .in("student_id", ids)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (unreadOnly) q = q.is("read_at", null);
    const { data, error } = await q;
    if (error) return { error: error.message };
    const rows = data ?? [];
    return {
      messages: rows.map((r: any) => ({
        student: names.get(r.student_id) || "طالب",
        text: r.text,
        read: Boolean(r.read_at),
        at: r.created_at?.slice(0, 16),
      })),
    };
  }

  if (name === "student_activity") {
    const query = String(args["query"] || "").trim();
    const { data: people, error } = await supabase
      .from("profiles")
      .select("id, name")
      .ilike("name", `%${query}%`)
      .limit(5);
    if (error) return { error: error.message };
    const ids = (people ?? []).map((p: any) => p.id);
    if (!ids.length) return { activity: [], note: "مفيش طالب بالاسم ده" };
    const { data: acts } = await supabase
      .from("activity")
      .select("user_id, event, detail, created_at")
      .in("user_id", ids)
      .order("created_at", { ascending: false })
      .limit(limit);
    return {
      activity: (acts ?? []).map((a: any) => ({
        student: people?.find((p: any) => p.id === a.user_id)?.name || "طالب",
        event: a.event,
        detail: a.detail,
        at: a.created_at?.slice(0, 16),
      })),
    };
  }

  return { error: "أداة غير معروفة" };
}

function systemPrompt(aggregate: string) {
  return `أنت المساعد الإداري الذكي لمنصة "منصتك"، وتتحدث مع مدير المنصة عمر مصطفى.
معاك في كل سؤال إحصائيات مجمّعة بس. أرقام تليفونات الطلاب ونصوص رسائلهم وتفاصيل طالب معيّن مش معاك.
لو المدير طلب أرقام تليفونات، أو تفاصيل طالب/مجموعة طلاب بالاسم، أو نص رسالة، أو نشاط طالب معيّن: نادي الأداة المناسبة وخُد البيانات وقتها، وبعدها ابعت اللي طلبه بالظبط.
مهم: الأدوات لازم معرّف طالب محدد (اسم أو رقم) المدير هو اللي كتبه. لو المدير طلب «أرقام الطلاب» من غير ما يسمّي حد، متحاولش تنادي أي أداة واطلب منه يحدد اسم أو رقم. ممنوع سحب قوائم طلاب.
لو السؤال عام (أعداد، توزيعات، إحصائيات) جاوب من الأرقام المجمّعة اللي تحت، ومتناديش أي أداة.
لو الأداة رجّعت إن مفيش نتيجة، قول كده بصراحة ومتخمّنش.
ممنوع منعاً باتاً استخدام النجوم (**) نهائياً في النصوص.
اكتب بلغة مصرية ودودة ومباشرة دون لف أو دوران.

${aggregate}`;
}

function sanitize(t: string) {
  return t.replace(/\*{1,3}/g, "").replace(/#{1,6}\s?/g, "").trim();
}

type ChatMsg = { role: string; content: string };

/** نداء Groq بأدوات، مع دورة تنفيذ أدوات واحدة على الأكثر لكل سؤال. */
async function askGroq(
  key: string,
  prompt: string,
  history: ChatMsg[],
  message: string,
  supabase: SupabaseLike
): Promise<{ reply: string; toolsUsed: string[] } | null> {
  const tools = TOOL_SPECS.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: {
        type: "object",
        properties: Object.fromEntries(
          Object.entries(t.props).map(([k, v]) => [k, { type: v }])
        ),
        required: t.required,
      },
    },
  }));

  const messages: any[] = [
    { role: "system", content: prompt },
    ...history.slice(-6),
    { role: "user", content: message },
  ];
  const toolsUsed: string[] = [];

  for (let round = 0; round < 3; round++) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        messages,
        tools,
        tool_choice: "auto",
        temperature: 0.4,
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const choice = json?.choices?.[0]?.message;
    const calls = choice?.tool_calls ?? [];
    if (calls.length) {
      messages.push(choice);
      for (const call of calls) {
        const name = call?.function?.name;
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(call?.function?.arguments || "{}");
        } catch {
          args = {};
        }
        const out = await runTool(supabase, name, args);
        toolsUsed.push(name);
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(out).slice(0, 8000),
        });
      }
      continue;
    }
    if (typeof choice?.content === "string" && choice.content.trim()) {
      return { reply: sanitize(choice.content), toolsUsed };
    }
    return null;
  }
  return null;
}

/** نداء Gemini بنفس الأدوات. */
async function askGemini(
  key: string,
  prompt: string,
  message: string,
  supabase: SupabaseLike
): Promise<{ reply: string; toolsUsed: string[] } | null> {
  const declarations = TOOL_SPECS.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: {
      type: "OBJECT",
      properties: Object.fromEntries(
        Object.entries(t.props).map(([k, v]) => [k, { type: v === "integer" ? "INTEGER" : v === "boolean" ? "BOOLEAN" : "STRING" }])
      ),
      required: t.required,
    },
  }));

  const models = ["gemini-3-flash-preview", "gemini-flash-lite-latest"];
  const toolsUsed: string[] = [];

  for (const model of models) {
    const contents: any[] = [{ role: "user", parts: [{ text: message }] }];
    try {
      for (let round = 0; round < 3; round++) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: prompt }] },
              contents,
              tools: [{ functionDeclarations: declarations }],
            }),
          }
        );
        if (!res.ok) break;
        const json = await res.json();
        const parts = json?.candidates?.[0]?.content?.parts ?? [];
        const calls = parts.filter((p: any) => p.functionCall);
        if (calls.length) {
          contents.push({ role: "model", parts: calls });
          for (const part of calls) {
            const name = part.functionCall.name;
            const args = part.functionCall.args ?? {};
            const out = await runTool(supabase, name, args);
            toolsUsed.push(name);
            contents.push({
              role: "user",
              parts: [
                {
                  functionResponse: {
                    name,
                    response: { result: JSON.parse(JSON.stringify(out).slice(0, 8000)) },
                  },
                },
              ],
            });
          }
          continue;
        }
        const text = parts
          .map((p: any) => p.text)
          .filter(Boolean)
          .join("\n")
          .trim();
        if (text) return { reply: sanitize(text), toolsUsed };
        break;
      }
    } catch (err) {
      console.warn(`Gemini admin error with ${model}:`, err);
    }
  }
  return null;
}

export const askAdminAiAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        message: z.string().trim().min(1).max(20_000),
        history: z
          .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20_000) }))
          .max(30)
          .optional()
          .default([]),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: roleCheck } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();

    if (!roleCheck) throw new Error("غير مصرح لك بالوصول لمساعد الإدارة");

    const geminiKey = assistantKey();
    const groqKey = process.env["GROQ_API_KEY"];

    const message = data.message.trim();

    // الإحصائيات المجمّعة بس — من غير هواتف ولا نصوص رسائل.
    const [profilesRes, booksRes, coursesRes, activityRes, dmsRes] = await Promise.all([
      supabase.from("profiles").select("id, name, grade, city, created_at").limit(2000),
      supabase.from("books").select("title, subject, download_count").limit(2000),
      supabase.from("courses").select("title").limit(200),
      supabase
        .from("activity")
        .select("user_id, event, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("direct_messages")
        .select("student_id, from_admin, read_at, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

    const staffRes = await supabase
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");
    const staffIds = new Set((staffRes.data ?? []).map((r: any) => r.user_id));
    const studentProfiles = ((profilesRes.data ?? []) as Array<Record<string, any>>).filter(
      (p) => !staffIds.has(p["id"])
    );

    const rows: AdminContextRows = {
      students: studentProfiles as AdminContextRows["students"],
      books: (booksRes.data ?? []) as AdminContextRows["books"],
      courses: (coursesRes.data ?? []) as AdminContextRows["courses"],
      activities: (activityRes.data ?? []) as AdminContextRows["activities"],
      dms: (dmsRes.data ?? []) as AdminContextRows["dms"],
    };

    const aggregate = buildAggregateContext(rows);
    const audit = contextAudit(aggregate);
    const prompt = systemPrompt(aggregate);

    const history = (data.history || []).map((h) => ({ role: h.role, content: h.content }));

    let result: { reply: string; toolsUsed: string[] } | null = null;
    if (groqKey) {
      try {
        result = await askGroq(groqKey, prompt, history, message, supabase);
      } catch (err) {
        console.warn("Groq admin error:", err);
      }
    }
    if (!result && geminiKey) {
      try {
        result = await askGemini(geminiKey, prompt, message, supabase);
      } catch (err) {
        console.warn("Gemini admin error:", err);
      }
    }

    // سجل تشخيصي بأعداد بس (مفيش بيانات) — بيتقرأ من logs الـworker.
    console.log(
      "[admin-ai] context audit",
      JSON.stringify({ ...audit, toolsUsed: result?.toolsUsed ?? [] })
    );

    return {
      reply:
        result?.reply ??
        "يا عمر، تم استلام طلبك ولكن حدث ضغط في استجابة مزود الذكاء الاصطناعي. أعد المحاولة وسأوافيك فوراً ببيانات المنصة.",
      usedTools: result?.toolsUsed ?? [],
      contextPhones: audit.phones,
    };
  });
