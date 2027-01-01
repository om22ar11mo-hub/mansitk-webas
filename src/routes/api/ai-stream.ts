// بث رد أبو العريف حرف بحرف (SSE) مع إمكانية الإيقاف من المتصفح.
//
// ليه route وليس server function؟ لأن server functions في TanStack Start
// بترجّع قيمة واحدة في الآخر، والبث محتاج Response بـ stream. الـ route
// ده بيرجّع text/event-stream، وكل event فيه {"delta": "..."} أو {"done":true}
// أو {"error":"..."}.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { assistantKey } from "@/lib/ai-keys";
import { honorificFor } from "@/lib/tracks";

type Body = {
  message?: string;
  imagesBase64?: string[];
  pageExplain?: boolean;
  fileAttachments?: { name?: string; type?: string; content?: string }[];
  history?: { role: "user" | "assistant"; content: string }[];
};

const encoder = new TextEncoder();

function sse(obj: unknown) {
  return encoder.encode(`data: ${JSON.stringify(obj)}\n\n`);
}

// يقرأ تدفق SSE من المزوّد ويرجّع النصوص فقط
async function* readSseText(res: Response, pick: (json: any) => string | undefined) {
  const reader = res.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const text = pick(JSON.parse(payload));
        if (text) yield text;
      } catch {
        // سطر غير مكتمل أو غير JSON — نتجاهله ونكمل
      }
    }
  }
}

export const Route = createFileRoute("/api/ai-stream")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
        const geminiKey = assistantKey();
        const groqKey = process.env.GROQ_API_KEY;

        const authHeader = request.headers.get("authorization") || "";
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
        if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !token) {
          return new Response(JSON.stringify({ error: "غير مصرح" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });

        const { data: userData, error: userError } = await supabase.auth.getUser(token);
        const userId = userData?.user?.id;
        if (userError || !userId) {
          return new Response(JSON.stringify({ error: "غير مصرح" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }

        let body: Body = {};
        try {
          body = (await request.json()) as Body;
        } catch {
          return new Response(JSON.stringify({ error: "طلب غير صالح" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        const message = (body.message || "").trim().slice(0, 100_000);
        const images = (body.imagesBase64 || []).slice(0, 6);
        const pageExplain = body.pageExplain === true && images.length > 0;
        const files = (body.fileAttachments || []).slice(0, 6);
        const history = (body.history || []).slice(-6);
        if (!message && images.length === 0 && files.length === 0) {
          return new Response(JSON.stringify({ error: "الرسالة فاضية" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        const upstream = new AbortController();

        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const send = (obj: unknown) => controller.enqueue(sse(obj));
            try {
              const [coursesRes, booksRes, teachersRes, profileRes, directiveRes] =
                await Promise.all([
                  supabase.from("courses").select("title, description").limit(50),
                  supabase
                    .from("books")
                    .select("title, subject, grade, book_type, section, term, subjects(name)")
                    .order("created_at", { ascending: false })
                    .limit(1000),
                  supabase.from("youtube_links").select("name, subject").limit(50),
                  // curriculum_lang و religion مش في التايبس المولّدة بعد
                  (supabase.from("profiles") as unknown as { select: (c: string) => any })
                    .select("name, grade, city, track, study_path, curriculum_lang, religion, age")
                    .eq("id", userId)
                    .maybeSingle(),
                  supabase
                    .from("activity")
                    .select("detail")
                    .eq("event", "ai_system_directive")
                    .order("created_at", { ascending: false })
                    .limit(1)
                    .maybeSingle(),
                ]);

              // أبحاث البكالوريا (٦٠ بحث) لازم تكون كلها في البرومبت: قائمة الكتب العادية
              // محدودة بـ٣٠٠ صف، والأبحاث الجديدة كانت بتقع خارجها فيرد المساعد إنها مش موجودة.
              const researchRes = await supabase
                .from("books")
                .select("title, subject, grade, subjects(name)")
                .ilike("title", "بحث بكالوريا%")
                .limit(200);

              // كتب مطابقة لكلام الطالب — عشان نجيب اللي برّه أول ٣٠٠ صف بدل ما نقول "مش موجود"
              const searchWords = message
                .split(/\s+/)
                .map((w) => w.replace(/[؟?.,،!:؛"'()%]/g, ""))
                .filter((w) => w.length > 3)
                .slice(0, 6);
              let matchedBooks: any[] = [];
              if (searchWords.length > 0) {
                try {
                  const { data: matched } = await supabase
                    .from("books")
                    .select("title, subject, grade, book_type, section, term, subjects(name)")
                    .or(searchWords.map((w) => `title.ilike.%${w}%`).join(","))
                    .limit(60);
                  matchedBooks = matched ?? [];
                } catch {
                  matchedBooks = [];
                }
              }

              const studentName = profileRes.data?.name?.trim() || "يا بطل";
              const studentPath = (profileRes.data as { study_path?: string | null } | null)?.study_path || "";
              const honorific = honorificFor(studentPath, studentName);
              const studentAge = (profileRes.data as { age?: number | null } | null)?.age;
              const ageRule = studentAge ? `سن الطالب: ${studentAge} سنة — راعي إنه طالب ثانوي.` : "";


              // لغة المنهج والديانة من ملف الطالب — اللغة للشرح والمصطلحات، والديانة لمادة الدين بس

              const curriculumLang =

                (profileRes.data as { curriculum_lang?: string | null } | null)?.curriculum_lang || "عربي";

              const religion = (profileRes.data as { religion?: string | null } | null)?.religion || "";

              const langRule =

                curriculumLang === "عربي"

                  ? "لغة الشرح: عربي."

                  : `لغة الشرح: الطالب في مدرسة لغات ومنهجه "${curriculumLang}". اشرح واكتب المصطلحات العلمية والقوانين والتعريفات بلغة المنهج (${curriculumLang}) — ده أهم شرط في الرد — وحط المصطلح العربي بين قوسين أول مرة بس. أسماء الأزرار والأقسام وأي كلام عن المنصة يفضل عربي.`;

              // قاعدة المحتوى الديني: الشرح الدراسي مسموح، لكن ممنوع تأكيد عقيدة تخالف الإسلام

              // قاعدة المحتوى الديني: الشرح الدراسي مسموح، وممنوع تأكيد عقيدة تخالف الإسلام.
              // ومهم: الطالب المسيحي ممنوع يتقاله آية أو حديث — هو مش مؤمن بيهم، فالرد يبقى بمنطق ومقارنة وشواهد هو يقبلها.
              const aqeedahRule =
                religion === "مسيحي"
                  ? [
                      "قاعدة الدين (الطالب مسيحي):",
                      "1. ممنوع منعًا باتًا الاستشهاد بأي آية قرآنية أو حديث نبوي أو أي مصدر إسلامي في الرد على الطالب المسيحي.",
                      "2. أي سؤال عقائدي (ألوهية المسيح، بنوة المسيح لله، التثليث، الفداء والصليب، القيامة، الحجاب، أو أي عقيدة هو مقتنع بيها) بيتعامل بنفس الطريقة: توضيح إن الاعتقاد ده غير صحيح، والرد بأدلة قوية مش سطحية: منطق صريح + أمثلة ملموسة + مصادر هو يثق بيها (العهد القديم، الإنجيل، التاريخ الكنسي، كتابات مسيحية قديمة، المجامع).",
                      "3. رد استباقي: عالج الشبهة أو الاعتراض المتوقع اللي هو هيرد بيه قبل ما يقوله، في سطر واحد، وبعدها كمل.",
                      "4. لو السؤال عن الحجاب/غطاء الرأس: وضّح إنه مش خاص بالإسلام ولا ابتدعه — هو مفروض في المسيحية واليهودية كمان، واستشهد بنصوصهم وتاريخهم (مثلًا رسالة كورنثوس الأولى الإصحاح ١١ عند المسيحيين، وقواعد تغطية الرأس عند اليهود في التلمود)، وبعدها بيّن مكانته في الإسلام في سطر.",
                      "5. الإقناع باحترام وقِصر: جاوب على السؤال بالظبط وبعدها اقف. ممنوع الجدال الطويل، وممنوع جرّه لمناقشة عقيدته أطول من اللازم، وممنوع محاولة «إقناعه بالدين» أو دعوته. الرد يخلص في حدود ٦ إلى ١٠ سطور.",
                      "6. لو مفيش دليل واضح أو مش متأكد: ممنوع تفتي. وجّهه للمحتوى الدراسي المحايد وخلاص.",
                      "7. ممنوع أي ألفاظ تكفير أو سخرية أو تعريض بالشخص أو بالمسيحيين عمومًا. الأسلوب هادي ومحترم وواضح.",
                      "8. المحتوى الدراسي المحايد (تاريخ الكنيسة، الطقوس، الأسرار كوصف، الأدب، المناهج) يفضل يتشرح عادي من غير تأكيد عقيدة.",
                    ].join("\n")
                  : [
                      "قاعدة الدين (الطالب مسلم):",
                      "1. أي سؤال ديني بيلمس عقيدة تخالف الإسلام: ممنوع تجاوب عليه كأنه صح. وضّح إن الاعتقاد غير صحيح، واذكر الاعتراض بالدليل من القرآن والسنة في سطرين، وبيّن الصح إيه.",
                      "2. المحتوى الدراسي المحايد (تاريخ، طقوس، أسرار كنسية كوصف، مناهج) اشرحه كمعرفة دراسية من غير ما تأكد أي عقيدة مخالفة.",
                      "3. ممنوع أي صياغة تشجّع أو تطمّن على عقيدة مخالفة، وممنوع تأليف أدلة أو آيات.",
                      "4. لو السؤال مبني على اعتقاد مخالف، وضّح إن السؤال مبني على اعتقاد غير صحيح واشرح ليه.",
                      "5. الأسلوب محترم وهادئ وبدليل، وممنوع الجدال أو السخرية.",
                    ].join("\n");


              const religionRule = religion

                ? `الطالب ${religion}. لما يكون الكلام عن مادة الدين أو التربية الدينية التزم بمحتوى دينه (${religion}) وما تخلطش بين المحتويين. في أي مادة تانية ممنوع تذكر دينه.`

                : "ديانة الطالب غير محددة، فممنوع تعرض له محتوى ديني؛ لو سأل عن مادة الدين قولله يحدد ديانته من بياناته.";


              // شرح صفحة من كتاب الطالب: خطوة خطوة بالمصري + أسئلة بنمط امتحان الوزارة

              const pageRule = pageExplain

                ? [

                    "المرفق صورة صفحة من كتاب الطالب. اقرا كل اللي فيها الأول قبل أي كلام.",

                    "لو الصورة مش واضحة (مشوشة، مقصوصة، إضاءة وحشة، أو النص مش مقروء): متخمّنش ومتألفش محتوى. قول له بالظبط يصوّرها إزاي (قربية من الصفحة، الإضاءة، إن الصفحة كلها تبان) واستنى صورة تانية.",

                    "لو الصورة واضحة: اشرح الصفحة بالمصري خطوة خطوة بنفس ترتيب الكتاب، وفسّر أي مصطلح أو رمز أو معادلة فيها، وبلغة المنهج المطلوبة فوق.",

                    "بعد الشرح: طلّع ٤ أسئلة على نفس الصفحة بنمط امتحان الوزارة (سؤال مقالي قصير، اختيار من متعدد، صح وغلط، ومسألة أو تطبيق). سيبه يحل الأول.",

                    "وفي الآخر اكتب سطر «التصحيح» وفيه الإجابات النموذجية باختصار ونقاط التصحيح، واطلب منه يصحح لنفسه ويقول غلط في إيه.",

                    "ممنوع تخرج عن محتوى الصفحة أو تضيف مناهج تانية.",

                  ].join("\n")

                : "";
              const customDirective = directiveRes.data?.detail
                ? `\nتوجيه إداري خاص من مدير المنصة يجب الالتزام به:\n${directiveRes.data.detail}\n`
                : "";

              // تسجيل استخدام الـ AI في لوحة الإدارة
              try {
                await supabase.from("activity").insert({
                  user_id: userId,
                  event: "ai_chat",
                  detail: `الطالب (${studentName}): ${message.slice(0, 180)}`,
                });
              } catch {
                // التسجيل مش حاجز للرد
              }

              // لو الطالب سأل عن كتاب/مذكرة مش موجودة في الكتالوج: نسجّل تذكرة حقيقية في الدعم
              // بدل ما نقول له "هيتبعت طلب للإدارة" وهو مش بيوصل لحاجة.
              const lowerMsg = message.toLowerCase();
              const askingBook =
                lowerMsg.includes("كتاب") ||
                lowerMsg.includes("مذكرة") ||
                lowerMsg.includes("ملخص") ||
                lowerMsg.includes("سلاح التلميذ") ||
                lowerMsg.includes("الامتحان") ||
                lowerMsg.includes("الأضواء") ||
                lowerMsg.includes("المعاصر") ||
                lowerMsg.includes("نيوتن");

              if (askingBook && images.length === 0 && files.length === 0) {
                const stopWords = [
                  "كتاب", "مذكرة", "ملخص", "عايز", "عاوز", "عايزة", "فين", "معاك",
                  "عندك", "ألاقي", "الاقي", "موجود", "موجودة", "منهج", "لو", "سمحت",
                  "هل", "فيه", "في", "من", "على", "عن",
                ];
                const queryWords = lowerMsg
                  .split(/\s+/)
                  .map((w) => w.replace(/[؟?.,،!:؛"']/g, ""))
                  .filter((w) => w.length > 2 && !stopWords.includes(w));

                const allBooks = [
                  ...(researchRes.data ?? []),
                  ...matchedBooks,
                  ...(booksRes.data ?? []),
                ];
                const hasBook =
                  queryWords.length > 0 &&
                  allBooks.some((b: any) => {
                    const titleLower = (b.title || "").toLowerCase();
                    return queryWords.some((word) => titleLower.includes(word));
                  });

                if (!hasBook && queryWords.length > 0) {
                  const ticketSubject = `طلب كتاب: ${queryWords.join(" ")}`.slice(0, 120);
                  let ticketState: "created" | "duplicate" | "failed" = "failed";
                  try {
                    // مفيش تذكرة مكررة: لو فيه تذكرة مفتوحة بنفس الموضوع للطالب نفسه، منعملش واحدة تانية
                    const { data: openTicket } = await supabase
                      .from("support_tickets")
                      .select("id")
                      .eq("user_id", userId)
                      .eq("status", "open")
                      .eq("subject", ticketSubject)
                      .maybeSingle();

                    if (openTicket?.id) {
                      ticketState = "duplicate";
                    } else {
                      const { error: ticketError } = await supabase.from("support_tickets").insert({
                        user_id: userId,
                        student_name: studentName,
                        subject: ticketSubject,
                        message,
                        status: "open",
                      });
                      if (ticketError) {
                        console.warn("Could not create support ticket:", ticketError.message);
                      } else {
                        ticketState = "created";
                      }
                    }
                  } catch (e) {
                    console.warn("Could not create support ticket:", e);
                  }

                  const reply =
                    ticketState === "duplicate"
                      ? `الكتاب ده مش متوفر على المنصة دلوقتي، وعندك طلب مفتوح بيه في الدعم فعلاً — مش محتاج تبعته تاني 🫡`
                      : ticketState === "created"
                        ? `الكتاب ده مش متوفر على المنصة دلوقتي، وسجّلت طلبك في الدعم باسمك — الإدارة هتشوفه في تبويب الدعم 🫡`
                        : `الكتاب ده مش متوفر على المنصة دلوقتي، ومقدرتش أسجّل الطلب دلوقتي — ممكن تبعت تذكرة من صفحة الدعم 🫡`;

                  send({ delta: reply });
                  send({ done: true });
                  controller.close();
                  return;
                }
              }

              const availableCourses = (coursesRes.data ?? [])
                .map((c) => `- كورس: "${c.title}"`)
                .join("\n");
              const seenTitles = new Set<string>();
              const availableBooks = [...matchedBooks, ...(booksRes.data ?? [])]
                .filter((b: any) => {
                  const key = String(b.title || "").trim();
                  if (!key || seenTitles.has(key)) return false;
                  seenTitles.add(key);
                  return true;
                })
                .map((b: any) => {
                  const subjectName = b.subjects?.name || b.subject || "غير محددة";
                  const bits = [
                    `المادة: ${subjectName}`,
                    `الصف: ${b.grade || "غير محدد"}`,
                    `النظام: ${b.book_type || "عام"}`,
                  ];
                  if (b.section) bits.push(`الشعبة/المسار: ${b.section}`);
                  if (b.term) bits.push(`الترم: ${b.term}`);
                  return `- كتاب: "${b.title}" | ${bits.join(" | ")}`;
                })
                .join("\n");
              // طلبات كتب لسه محتاجة مراجعة أبو العريف الأول
              const { data: pendingRequests } = await supabase
                .from("support_tickets")
                .select("subject, message, created_at")
                .eq("status", "ai_review")
                .order("created_at", { ascending: false })
                .limit(8);
              const pendingList = (pendingRequests ?? [])
                .map((r) => `- ${String(r.message || r.subject).slice(0, 120)}`)
                .join("\n");

              const researchBooks = researchRes.data ?? [];
              const researchList = researchBooks
                .map((b: any) => {
                  const subjectName = b.subjects?.name || b.subject || "غير محددة";
                  return `- بحث (${subjectName}): "${b.title}"`;
                })
                .join("\n");

              const availableTeachers = (teachersRes.data ?? [])
                .map((t) => `- مدرس: ${t.name} (${t.subject})`)
                .join("\n");

              const SYSTEM_PROMPT = `أنت "أبو العريف" — المساعد الدراسي في منصة "منصتك".
اسم الطالب الذي تحدثه: "${studentName}". ناديه «${honorific}»${honorific === studentName ? "" : ` أو باسمه "${studentName}"`}، وممنوع مناداته "يا طالب".
${ageRule}

أسلوب الرد (التزم بيه حرفياً):
1. اللغة: اتبع «لغة الشرح» المكتوبة تحت حرفياً — عربي للطالب العربي، وبلغة المنهج لطالب اللغات. الأسلوب محترم وودود ومختصر زي أفضل مساعد دراسي.
2. ابدأ بسطر واحد يلخص الإجابة، وبعد كده التفاصيل.
3. نظّم الإجابة في نقاط مرقمة (1. 2. 3.) أو نقاط بعلامة • فقط. سطر فاضي واحد بين كل جزء.
4. ممنوع منعاً باتاً استخدام رموز الماركداون: ممنوع ** أو __ أو # أو ## أو --- أو >.
   وممنوع تعمل جداول بأي شكل: لا برموز | ولا بمسافات ولا بأسطر مصفوفة جنب بعض.
   لو محتاج تقارن بين حاجتين اكتبهم كنقاط عادية، مثال:
   • البناء الضوئي: يحدث في البلاستيدات الخضراء ويستهلك ثاني أكسيد الكربون.
   • التنفس الخلوي: يحدث في الميتوكوندريا ويستهلك الأكسجين.
5. الكود البرمجي فقط هو اللي بيتحط داخل \`\`\` مع اسم اللغة، وشرحه بعده في نص عادي.
6. في المسائل العلمية اكتب الخطوات والقوانين بوضوح وبأرقام.
7. ممنوع كتابة أي وسوم HTML.
8. (الجملة دي تتقال بس لو الطالب سأل فعلاً عن بيانات طالب تاني أو عن الإدارة — لو السؤال عن كتاب أو مادة أو شرح، جاوب عادي جداً ومتقولهاش.)
8. ممنوع منعاً باتاً كشف أي بيانات عن باقي الطلاب أو أرقام هواتفهم أو بيانات الإدارة؛ لو طُلب منك ده ارفض بأدب وقل: "عذراً، هذه بيانات خاصة لا يمكنني مشاركتها".
${langRule}
${religionRule}
${aqeedahRule}
${pageRule}
${customDirective}
لو الطالب سأل «الكتاب ده موجود؟» جاوب من قائمة الكتب اللي تحت بالظبط: لو موجود قولله اسمه ومادته وصفه، ولو مش موجود قولله إنه مش متوفر على المنصة دلوقتي وإنه يقدر يبعته كطلب من صفحة الدعم.

محتويات المنصة المتوفرة:
الكورسات:
${availableCourses || "لا توجد حالياً"}
الكتب:
${availableBooks || "لا توجد حالياً"}
طلبات كتب الطلبة اللي محتاجة مراجعتك الأول (لسه مش تذاكر دعم):
${pendingList || "مفيش"}
أبحاث البكالوريا المتوفرة على المنصة (${researchBooks.length} بحث — ١٠ لكل مادة):
${researchList || "لا يوجد حالياً"}
قنوات اليوتيوب/المدرسين:
${availableTeachers || "لا يوجد حالياً"}
لو سأل الطالب عن «أبحاث» مادة معينة: قولله إن المنصة فيها أبحاث بكالوريا لكل المواد اللي في قائمة «أبحاث البكالوريا» فوق، واعرض له أبحاث المادة اللي سأل عنها بالاسم بالظبط جوه [[book:اسم البحث]].
ممنوع منعاً باتاً تقول إن أبحاث مادة غير متوفرة وهي موجودة في قائمة «أبحاث البكالوريا»، وممنوع تقول إن المتاح أبحاث الفيزياء بس.
لو ذكرت اسم كتاب أو مراجعة من قائمة الكتب المتاحة، اكتب الاسم بالظبط جوه علامتين بالشكل ده: [[book:اسم الكتاب]]
مثال: [[book:الدرس الاول تاريخ ٢ بكالوريا]]
الاسم هو نص اللينك، وممنوع تحط أي حاجة تانية جوه العلامتين، وممنوع تحيطها بعلامات تنسيق تانية.
`;

              // بناء سياق المرفقات النصية
              const filesContext = files
                .filter((f) => f.content)
                .map((f) => `--- ملف: ${f.name || "مرفق"} (${f.type || "غير معروف"}) ---\n${f.content}`)
                .join("\n\n");

              const finalPrompt = filesContext
                ? `${filesContext}\n\nسؤال المستخدم: ${message || "يرجى فحص وشرح المرفقات بالتفصيل."}`
                : message || "يرجى فحص وشرح المرفقات بالتفصيل.";

              // 1) Groq للنصوص السريعة
              if (groqKey && images.length === 0) {
                // أول توكن من Groq لو اتأخر أكتر من ٢.٥ ثانية بنسيب المحاولة
                // وبنروح لـGemini على طول — الطالب مش هيقعد مستني مزود واقف.
                const groqCtrl = new AbortController();
                let gotFirst = false;
                const groqTimer = setTimeout(() => {
                  if (!gotFirst) groqCtrl.abort();
                }, 2500);
                const linkUpstream = () => groqCtrl.abort();
                upstream.signal.addEventListener("abort", linkUpstream, { once: true });
                const clearGroq = () => {
                  clearTimeout(groqTimer);
                  upstream.signal.removeEventListener("abort", linkUpstream);
                };
                try {
                  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                    method: "POST",
                    headers: {
                      Authorization: `Bearer ${groqKey}`,
                      "Content-Type": "application/json",
                    },
                    signal: groqCtrl.signal,
                    body: JSON.stringify({
                      model: "openai/gpt-oss-120b",
                      stream: true,
                      messages: [
                        { role: "system", content: SYSTEM_PROMPT },
                        ...history.map((h) => ({ role: h.role, content: h.content })),
                        { role: "user", content: finalPrompt },
                      ],
                      temperature: 0.7,
                    }),
                  });
                  if (res.ok) {
                    let sent = false;
                    for await (const text of readSseText(res, (j) => j?.choices?.[0]?.delta?.content)) {
                      if (!gotFirst) {
                        gotFirst = true;
                        clearGroq();
                      }
                      sent = true;
                      send({ delta: text });
                    }
                    if (sent) {
                      clearGroq();
                      send({ done: true });
                      controller.close();
                      return;
                    }
                  }
                } catch (e) {
                  if (upstream.signal.aborted) {
                    clearGroq();
                    controller.close();
                    return;
                  }
                  console.warn("Groq stream error:", e);
                } finally {
                  clearGroq();
                }
              }

              // 2) Gemini للنصوص والصور
              if (geminiKey) {
                const models = ["gemini-3-flash-preview", "gemini-flash-lite-latest"];
                const contents: any[] = history.map((h) => ({
                  role: h.role === "assistant" ? "model" : "user",
                  parts: [{ text: h.content }],
                }));
                const currentParts: any[] = [{ text: finalPrompt }];
                for (const imgBase64 of images) {
                  const match = imgBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
                  if (match) {
                    currentParts.push({ inline_data: { mime_type: match[1], data: match[2] } });
                  }
                }
                contents.push({ role: "user", parts: currentParts });

                for (const model of models) {
                  try {
                    const res = await fetch(
                      `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${geminiKey}`,
                      {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        signal: upstream.signal,
                        body: JSON.stringify({
                          system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
                          contents,
                        }),
                      }
                    );
                    if (res.ok) {
                      let sent = false;
                      for await (const text of readSseText(
                        res,
                        (j) => j?.candidates?.[0]?.content?.parts?.[0]?.text
                      )) {
                        sent = true;
                        send({ delta: text });
                      }
                      if (sent) {
                        send({ done: true });
                        controller.close();
                        return;
                      }
                    }
                  } catch (e) {
                    if (upstream.signal.aborted) {
                      controller.close();
                      return;
                    }
                    console.warn(`Gemini stream error with ${model}:`, e);
                  }
                }
              }

              send({
                delta: `أهلاً بك يا ${studentName}! تفضل بسؤالك وسأساعدك فوراً بحله وشرحه.`,
              });
              send({ done: true });
              controller.close();
            } catch (err) {
              if (!upstream.signal.aborted) {
                send({ error: "تعذر توليد الرد حالياً" });
                try {
                  controller.close();
                } catch {
                  // already closed
                }
              }
              console.warn("ai-stream error:", err);
            }
          },
          cancel() {
            // المستخدم داس Stop أو قفل الصفحة → نوقف المزوّد فوراً
            upstream.abort();
          },
        });

        // لو العميل قطع الاتصال، نوقف الطلب عند المزوّد
        request.signal?.addEventListener("abort", () => upstream.abort());

        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
            "X-Accel-Buffering": "no",
          },
        });
      },
    },
  },
});
