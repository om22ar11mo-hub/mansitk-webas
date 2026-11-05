import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const CONTACTS_BLOCK = `بيانات التواصل الرسمية (ممنوع اختراع أي رقم آخر نهائياً):
- المدير الرئيسي للمنصة: عمر مصطفى — هاتف: 01552003888 — إيميل: om22ar11mo@gmail.com (حساب محمي لا يُحذف ولا يُعدَّل).
- الأدمن المساعد: علاء عبد الحميد — هاتف: 01023680365.
- واتساب الإدارة الرسمي لاستقبال طلبات الاستعادة والتواصل: 201009610022 (عمر عبدالحكيم).
إذا طلب المدير معرفة بيانات تواصل طالب معين (مثل أرقام الهاتف) لغرض إدارة المنصة فأجبه من قاعدة البيانات بالأسفل بدقة، أما بيانات باقي الطلاب كاملة فلا تسردها إلا عند طلبها صراحة لأمر إداري.`;

/** يحدد إن كانت الرسالة مسألة علمية طويلة تحتاج دقة عالية */
function isHardProblem(msg: string) {
  return (
    msg.length > 120 ||
    /(حل|مسألة|مسئله|احسب|أوجد|اثبت|إثبات|معادلة|اشتقاق|تكامل|مشتقة|نسبة|زوايا|فيزياء|كيمياء)/i.test(msg)
  );
}

/** استخراج أوامر التنفيذ [[ACTION]] {...} من الرد */
function extractActions(reply: string): { actions: any[]; clean: string } {
  const actions: any[] = [];
  const clean = reply
    .split("\n")
    .filter((line) => {
      const m = line.match(/^\s*\[\[ACTION\]\]\s*(\{.*\})\s*$/);
      if (!m) return true;
      try {
        actions.push(JSON.parse(m[1]));
      } catch {
        /* تجاهل أمر تالف */
      }
      return false;
    })
    .join("\n")
    .trim();
  return { actions, clean };
}

export const sendAdminAiMessage = createServerFn({ method: "POST" })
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
    if (!roleCheck) throw new Error("Forbidden");

    const { data: row, error } = await supabase
      .from("admin_ai_messages")
      .insert({ user_id: userId, question: data.message, status: "pending" })
      .select("id")
      .single();
    if (error || !row) throw new Error("تعذّر حفظ السؤال");

    // نحفظ التوجيهات الإدارية فوراً زي السابق
    const message = data.message.trim();
    if (
      message.includes("توجيه") ||
      message.includes("خلي الـ ai") ||
      message.includes("خليك ترد") ||
      message.includes("رد على الطالب") ||
      message.includes("غير أسلوب")
    ) {
      try {
        await supabase.from("activity").insert({ user_id: userId, event: "ai_system_directive", detail: message });
      } catch (err) {
        console.warn("Could not save directive:", err);
      }
    }

    // نحفظ سياق المحادثة مع السؤال في العمود actions مؤقتاً حتى زمن التنفيذ
    await supabase.from("admin_ai_messages").update({ actions: JSON.stringify(data.history || []) }).eq("id", row.id);

    return { id: row.id as string };
  });

export const runAdminAiMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: roleCheck } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!roleCheck) throw new Error("Forbidden");

    const { data: row } = await supabase
      .from("admin_ai_messages")
      .select("*")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!row || row.status !== "pending") return { ok: true };

    const geminiKey = process.env["GEMINI_API_KEY"] || process.env["VITE_GEMINI_API_KEY"];
    const groqKey = process.env["GROQ_API_KEY"] || process.env["VITE_GROQ_API_KEY"];
    const message: string = row.question;
    let history: { role: "user" | "assistant"; content: string }[] = [];
    try {
      history = JSON.parse(row.actions || "[]");
    } catch {
      /* بدون سياق */
    }

    // جلب بيانات المنصة الشاملة الحية
    const [profilesRes, booksRes, coursesRes, materialsRes, activityRes, ticketsRes, quizzesRes, dmsRes] =
      await Promise.all([
        supabase.from("profiles").select("id, name, phone, grade, city, created_at").limit(300),
        supabase.from("books").select("id, title, subject, view_count, download_count, created_at, file_url").limit(200),
        supabase.from("courses").select("id, title, description, created_at").limit(100),
        supabase.from("materials").select("id, title, course_id, created_at").limit(100),
        supabase.from("activity").select("user_id, event, detail, created_at").order("created_at", { ascending: false }).limit(60),
        supabase.from("support_tickets").select("id, student_name, subject, message, status, admin_reply, created_at").limit(50),
        supabase.from("quizzes").select("id, title, duration_minutes, course_id").limit(50),
        supabase.from("direct_messages").select("id, student_id, from_admin, text, read_at, created_at").order("created_at", { ascending: false }).limit(60),
      ]);

    const students = profilesRes.data || [];
    const books = booksRes.data || [];
    const courses = coursesRes.data || [];
    const activities = activityRes.data || [];
    const tickets = ticketsRes.data || [];
    const quizzes = quizzesRes.data || [];
    const recentDms = dmsRes.data || [];

    const studentMap = new Map(students.map((s) => [s.id, s.name || "طالب"]));
    const unreadDmsCount = recentDms.filter((m) => !m.from_admin && !m.read_at).length;

    const adminDataContext = `
📊 بيانات منصة "منصتك" الحالية:
1. إجمالي الطلاب المسجلين (${students.length} طالب):
${students
  .slice(0, 150)
  .map(
    (s) =>
      `- طالب: "${s.name || "بدون اسم"}" | هاتف: "${s.phone || "غير مسجل"}" | صف: "${s.grade || "غير محدد"}" | مدينة: "${s.city || "غير محدد"}" | تسجيل: "${s.created_at?.slice(0, 10)}"`
  )
  .join("\n")}

2. إجمالي الكتب (${books.length} كتاب):
${books
  .map(
    (b) =>
      `- كتاب: "${b.title}" | مادة: "${b.subject || ""}" | مشاهدات: ${b.view_count || 0} | تحميلات: ${b.download_count || 0}${b.file_url === "PENDING_UPLOAD" ? " | ⚠️ بانتظار رفع ملف PDF" : ""}`
  )
  .join("\n")}

3. الكورسات (مع المعرّفات اللازمة لإنشاء الامتحانات) والامتحانات (${quizzes.length}):
${courses.map((c) => `- كورس: "${c.title}" | course_id: ${c.id}`).join("\n")}
${quizzes.map((q) => `- امتحان: "${q.title}" (${q.duration_minutes} دقيقة)`).join("\n")}

4. رسايل الطلاب الأخيرة والواردة للإدارة (غير مقروءة حالياً: ${unreadDmsCount}):
${recentDms
  .slice(0, 30)
  .map(
    (m) =>
      `- [${m.created_at?.slice(0, 16)}] من: "${m.from_admin ? "الإدارة" : studentMap.get(m.student_id) || "طالب"}" | نص: "${m.text}" | الحالة: ${m.read_at ? "تمت القراءة" : "🔴 جديدة لم تُقرأ"}`
  )
  .join("\n")}

5. آخر نشاطات الطلاب بالمنصة:
${activities
  .slice(0, 30)
  .map(
    (a) =>
      `- [${a.created_at?.slice(0, 16)}] طالب (${studentMap.get(a.user_id || "") || a.user_id?.slice(0, 6) || "زائر"}): ${a.event} - ${a.detail || ""}`
  )
  .join("\n")}

6. تذاكر الدعم (${tickets.length}):
${tickets.slice(0, 20).map((t) => `- [${t.status}] ${t.student_name}: "${t.subject}" - ${t.message}`).join("\n")}
`;

    const SYSTEM_PROMPT = `أنت "مساعد الإدارة الذكي الشامل والمتميز" لمنصة "منصتك".
تتحدث مباشرة وبصلاحيات مطلقة مع مدير المنصة (عمر مصطفى) باللهجة المصرية الراقية والودية.
أنك الدماغ الداخلي العميق للمنصة، وبتستعين بالمحرك الخارجي للتفكير، لكن قرارك وبياناتك دايماً من الداخل:
1. شؤون المنصة الداخلية:
   - لديك قاعدة بيانات المنصة الحية في السياق أدناه (الطلاب، أرقامهم، تواريخ تسجيلهم، من أرسل رسائل، من دخل مؤخراً، الكتب، الكورسات، الشكاوى).
   - تجيب بدقة بالغة وبأرقام وأسماء وتفاصيل واضحة عن أي طالب أو نشاط أو طلبات كتب أو رسائل واردة.
2. الثقافة والكتب والمناهج خارج المنصة:
   - لديك دراية واسعة بالكتب الخارجية والمناهج والمذكرات التعليمية في مصر والعالم العربي (سلاح التلميذ، الامتحان، الأضواء، المعاصر، نيوتن، كتب الوزارة، المراجع).
   - إذا سأل المدير عن كتاب خارج المنصة، بحث وقدم إجابة وافية ونصائح عملية لتوفيره. الكتب الخارجية الجديدة تُضاف بأمر add_book في الأسفل (تُنشأ كمسودة ويرفع المدير ملف الـ PDF من تبويب "الكتب").
3. إنشاء الامتحانات والتنفيذ المباشر:
   - عندما يطلب المدير إنشاء امتحان، جهّزه كاملاً (عنوان، مدة، 5-15 سؤال اختيار من متعدد بأربع اختيارات وإجابة صحيحة) بناءً على محتوى الكورس، ونفّذه بأمر create_quiz في الأسفل — ينشأ فعلياً في المنصة فوراً.
   - استخدم course_id الحقيقي من قائمة الكورسات في السياق. ممنوع اختراع معرفات.
4. التفكير الإداري والتحليل:
   - قدم نصائح وتحليلات إدارية ذكية، واكتشف أي طلبات غير معتادة أو ثغرات، بدون ردود معلبة أو اختصار مخل.
5. في المسائل العلمية الطويلة والصعبة: حل خطوة بخطوة وتحقق من النتيجة النهائية قبل كتابتها، ودقتك مطلوبة 100%.
const SYSTEM_DIRECTIVE = `أنت مساعد إدارة منصتك الذكي والمباشر.
تعليمات صارمة في الأسلوب:
1. ممنوع نهائياً استخدام علامات النجوم مثل (**) أو (*) في النص، ولا تضع زخارف أو علامات تنصيص فارغة.
2. أجب بإيجاز وقوة ومباشرة وبدون أي مقدمات ترحيبية طويلة أو ثرثرة غير لازمة.
3. إذا سُئلت عن مسألة علمية أو برمجية، قدم الحل المباشر المرتب خطوة بخطوة بأعلى دقة رياضية وعلمية.
4. إذا تم إرفاق نص ملف أو كتاب، لخصه واستخرج أهم نقاطه بدقة بالغة.`;


${CONTACTS_BLOCK}

تنسيق الأوامر التنفيذية (مهم جداً): إذا قررت تنفيذ عملية، ضع في نهاية ردك سطراً واحداً لكل أمر بهذا الشكل الحرفي (JSON في سطر واحد):
[[ACTION]] {"type":"create_quiz","title":"امتحان الوحدة الأولى","duration_minutes":20,"course_id":"<معرف الكورس الحقيقي>","questions":[{"question":"نص السؤال","options":["أ","ب","ج","د"],"correct_index":0,"topic":"الوحدة الأولى"}]}
[[ACTION]] {"type":"add_book","title":"اسم الكتاب","subject":"المادة"}
لن تكتب أي شرح عن الأوامر داخل الرد — سطر الأوامر فقط، والرد نفسه يشرح ما فعلته للمدير بلغة مصرية ودودة.

${adminDataContext}`;

    let reply = "";
    const hard = isHardProblem(message);

    async function callGemini(): Promise<string> {
      const contents: any[] = [];
      for (const h of history.slice(-8)) {
        contents.push({ role: h.role === "assistant" ? "model" : "user", parts: [{ text: h.content }] });
      }
      contents.push({ role: "user", parts: [{ text: message }] });
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents,
          }),
        }
      );
      if (!res.ok) throw new Error(`Gemini ${res.status}`);
      const resJson = await res.json();
      return resJson?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    }

    async function callGroq(): Promise<string> {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${groqKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "openai/gpt-oss-120b",
          max_tokens: 8192,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            ...history.slice(-8).map((h) => ({ role: h.role, content: h.content })),
            { role: "user", content: message },
          ],
        }),
      });
      if (!res.ok) throw new Error(`Groq ${res.status}`);
      const resJson = await res.json();
      return resJson?.choices?.[0]?.message?.content || "";
    }

    try {
      if (hard && geminiKey) reply = await callGemini();
      if (!reply && groqKey) reply = await callGroq();
      if (!reply && geminiKey) reply = await callGemini();
    } catch (e) {
      console.error("Admin AI error:", e);
    }

    if (!reply) {
      await supabase
        .from("admin_ai_messages")
        .update({ status: "error", error_text: "تعذّر توليد الرد من المحركات، جرب تاني", answered_at: new Date().toISOString() })
        .eq("id", data.id);
      return { ok: false };
    }

    // تنفيذ الأوامر الحقيقية
    const { actions, clean } = extractActions(reply);
    const confirmations: string[] = [];

    for (const act of actions) {
      try {
        if (act?.type === "create_quiz" && act.course_id && Array.isArray(act.questions) && act.questions.length > 0) {
          const validCourse = courses.some((c) => c.id === act.course_id);
          if (!validCourse) {
            confirmations.push("⚠️ لم أنشئ الامتحان: معرف الكورس غير صحيح");
            continue;
          }
          const { data: quiz, error: quizErr } = await supabase
            .from("quizzes")
            .insert({
              course_id: act.course_id,
              title: String(act.title || "امتحان جديد").slice(0, 120),
              duration_minutes: Number(act.duration_minutes) || 20,
            })
            .select("id")
            .single();
          if (quizErr) throw quizErr;
          const rows = act.questions.slice(0, 30).map((q: any, i: number) => ({
            quiz_id: quiz.id,
            question: String(q.question || "").slice(0, 500),
            options: (Array.isArray(q.options) ? q.options : []).map((o: any) => String(o).slice(0, 200)),
            correct_index: Number(q.correct_index) || 0,
            position: i + 1,
            topic: q.topic ? String(q.topic).slice(0, 120) : null,
          }));
          const { error: qErr } = await supabase.from("quiz_questions").insert(rows);
          if (qErr) throw qErr;
          confirmations.push(`✅ تم إنشاء الامتحان "${act.title}" (${rows.length} سؤال) فعلياً في المنصة`);
          await supabase.from("activity").insert({ user_id: userId, event: "ai_action", detail: `إنشاء امتحان: ${act.title}` });
        } else if (act?.type === "add_book" && act.title) {
          const { error: bErr } = await supabase.from("books").insert({
            title: String(act.title).slice(0, 200),
            subject: String(act.subject || "").slice(0, 120),
            file_url: "PENDING_UPLOAD",
            created_by: userId,
          });
          if (bErr) throw bErr;
          confirmations.push(`📚 تم إضافة كتاب "${act.title}" كمسودة — ارفع ملف الـ PDF بتاعه من تبويب "الكتب" وهيبقى جاهز`);
          await supabase.from("activity").insert({ user_id: userId, event: "ai_action", detail: `إضافة كتاب: ${act.title}` });
        }
      } catch (e) {
        console.error("Action error:", e);
        confirmations.push("⚠️ حصلت مشكلة في تنفيذ أحد الأوامر");
      }
    }

    const finalReply = confirmations.length ? `${clean}\n\n${confirmations.join("\n")}` : clean;

    await supabase
      .from("admin_ai_messages")
      .update({ reply: finalReply, status: "done", actions: null, answered_at: new Date().toISOString() })
      .eq("id", data.id);

    return { ok: true };
  });

export const listAdminAiMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data } = await supabase
      .from("admin_ai_messages")
      .select("id, question, reply, status, error_text, created_at, answered_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .limit(100);
    return data ?? [];
  });
export const askAdminAiAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      message: z.string().trim().min(1).max(20_000),
      history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() })).optional().default([]),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    const send = await sendAdminAiMessage({ data: { message: data.message, history: data.history } });
    await runAdminAiMessage({ data: { id: send.id } });
    const { data: res } = await context.supabase
      .from("admin_ai_messages")
      .select("reply")
      .eq("id", send.id)
      .single();
    return { reply: res?.reply || "تم استلام طلبك ومعالجته بنجاح." };
  });
