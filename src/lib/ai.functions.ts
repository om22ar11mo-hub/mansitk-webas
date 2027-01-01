import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assistantKey } from "@/lib/ai-keys";
import { honorificFor } from "@/lib/tracks";

export const askAiAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        message: z.string().trim().min(1).max(100_000),
        imagesBase64: z.array(z.string()).optional().default([]),
        fileAttachments: z
          .array(
            z.object({
              name: z.string(),
              type: z.string(),
              content: z.string().optional(),
            })
          )
          .optional()
          .default([]),
        history: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string().max(20_000),
            })
          )
          .max(20)
          .optional()
          .default([]),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const geminiKey = assistantKey();
    const groqKey = process.env["GROQ_API_KEY"];

    const message = data.message.trim();
    const images = data.imagesBase64 || [];
    const files = data.fileAttachments || [];

    // جلب بيانات الطالب ومحتوى المنصة وتوجيهات الإدارة
    const [coursesRes, booksRes, teachersRes, profileRes, directiveRes] = await Promise.all([
      supabase.from("courses").select("title, description").limit(50),
      supabase.from("books").select("title, subject").order("created_at", { ascending: false }).limit(1000),
      supabase.from("youtube_links").select("name, subject").limit(50),
      // curriculum_lang و religion لسه مش في التايبس المولّدة، فبنقراهم من غير تايب
      (supabase.from("profiles") as unknown as { select: (c: string) => any })
        .select("name, phone, grade, city, track, study_path, curriculum_lang, religion, age")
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

    // أبحاث البكالوريا كلها لازم تبقى في البرومبت — قائمة الكتب محدودة بـ١٠٠ صف
    const { data: researchData } = await supabase
      .from("books")
      .select("title, subject")
      .ilike("title", "بحث بكالوريا%")
      .limit(200);
    const researchBooks = researchData ?? [];

    const studentName = profileRes.data?.name?.trim() || "يا بطل";
    // اللقب حسب المسار: «دكتور» للطب وعلوم الحياة، «مهندس» للهندسة وعلوم الحاسب، غير كده الاسم.
    const studentPath = (profileRes.data as { study_path?: string | null } | null)?.study_path || "";
    const honorific = honorificFor(studentPath, studentName);
    const studentAge = (profileRes.data as { age?: number | null } | null)?.age;
    const ageRule = studentAge ? `سن الطالب: ${studentAge} سنة — راعي إنه طالب ثانوي.` : "";
    // لغة المنهج: طالب اللغات بياخد الشرح والمصطلحات والقوانين بلغة منهجه، والواجهة عربي.
    const curriculumLang =
      (profileRes.data as { curriculum_lang?: string | null } | null)?.curriculum_lang || "عربي";
    // الديانة بتتفلتر بيها مادة الدين بس. لو مش محددة، مفيش محتوى ديني.
    const religion = (profileRes.data as { religion?: string | null } | null)?.religion || "";
    const langRule =
      curriculumLang === "عربي"
        ? `لغة الشرح: عربي زي ما هو مكتوب فوق (الواجهة والأزرار عربي دايمًا).`
        : `لغة الشرح: الطالب في مدرسة لغات ومنهجه "${curriculumLang}". اشرح واكتب المصطلحات العلمية والقوانين والتعريفات بلغة المنهج (${curriculumLang})، وحط جانبها المصطلح العربي بين قوسين أول مرة بس. أسماء الأزرار والأقسام وأي كلام عن المنصة يفضل عربي.`;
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
      ? `الطالب ${religion}. لما يكون الكلام عن مادة الدين أو التربية الدينية، التزم بمحتوى دينه (${religion}) وما تخلطش بين المحتويين. في أي مادة تانية ممنوع تذكر دينه أو تفرض عليه حاجة دينية.`
      : `ديانة الطالب غير محددة، فممنوع تعرض له محتوى ديني أو تفرض عليه مادة دين معينة؛ لو سأل عن مادة الدين قولله يحدد ديانته من بياناته عشان تعرض له المحتوى المناسب.`;
    const customDirective = directiveRes.data?.detail
      ? `\nتوجيه إداري خاص من مدير المنصة يجب الالتزام به:\n${directiveRes.data.detail}\n`
      : "";

    // حماية من السبام الآلي بس — مفيش حد يومي للطالب.
    // لو آخر سؤال كان أقل من ٣ ثواني، بنرفض الطلب السريع المتكرر.
    const { data: lastAsk } = await supabase
      .from("activity")
      .select("created_at")
      .eq("user_id", userId)
      .eq("event", "ai_chat")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastAsk?.created_at) {
      const gap = Date.now() - new Date(lastAsk.created_at).getTime();
      if (gap >= 0 && gap < 3000) {
        throw new Error("استنى لحظة قبل ما تبعت سؤال تاني 🙏");
      }
    }

    // تسجيل استخدام الـ AI في قاعدة البيانات فوراً لتظهر الرسالة في لوحة الإدارة
    try {
      await supabase.from("activity").insert({
        user_id: userId,
        event: "ai_chat",
        detail: `الطالب (${studentName}): ${message.slice(0, 180)}`,
      });
    } catch (e) {
      console.warn("Could not log ai activity:", e);
    }

    // فحص طلب الكتب والمذكرات: إذا كان الكتاب غير متوفر، رد فوري قصير وإرسال تنبيه للإدارة
    const lowerMsg = message.toLowerCase();
    const isAskingBook =
      lowerMsg.includes("كتاب") ||
      lowerMsg.includes("مذكرة") ||
      lowerMsg.includes("ملخص") ||
      lowerMsg.includes("سلاح التلميذ") ||
      lowerMsg.includes("الامتحان") ||
      lowerMsg.includes("الأضواء") ||
      lowerMsg.includes("المعاصر") ||
      lowerMsg.includes("نيوتن");

    // لو فيه صورة أو ملف مرفق، الرسالة تتوجه للمساعد بدل رد "الكتاب غير متوفر" الجاهز
    if (isAskingBook && images.length === 0 && files.length === 0) {
      const allBooks = booksRes.data ?? [];
      const queryWords = lowerMsg
        .split(/\s+/)
        .filter((w) => w.length > 2 && !["كتاب", "مذكرة", "ملخص", "عايز", "عاوز", "فين", "معاك", "عندك", "ألاقي", "الاقي", "موجود"].includes(w));

      const hasBook = queryWords.length > 0 && allBooks.some((b) => {
        const titleLower = (b.title || "").toLowerCase();
        return queryWords.some((word) => titleLower.includes(word));
      });

      if (!hasBook && queryWords.length > 0) {
        // تذكرة حقيقية في الدعم بدل رسالة وهمية "هيتبعت للإدارة"
        const ticketSubject = `طلب كتاب: ${queryWords.join(" ")}`.slice(0, 120);
        try {
          const { data: openTicket } = await supabase
            .from("support_tickets")
            .select("id")
            .eq("user_id", userId)
            .eq("status", "open")
            .eq("subject", ticketSubject)
            .maybeSingle();
          if (!openTicket?.id) {
            await supabase.from("support_tickets").insert({
              user_id: userId,
              student_name: studentName,
              subject: ticketSubject,
              message,
              status: "open",
            });
          }
        } catch (e) {
          console.warn("Could not create support ticket:", e);
        }

        return {
          reply:
            "الكتاب ده مش متوفر على المنصة دلوقتي، وسجّلت طلبك في الدعم باسمك — الإدارة هتشوفه في تبويب الدعم 🫡",
        };
      }
    }

    const availableCourses = (coursesRes.data ?? []).map((c) => `- كورس: "${c.title}"`).join("\n");
    const availableBooks = (booksRes.data ?? []).map((b) => `- كتاب: "${b.title}" (${b.subject || ""})`).join("\n");
    const availableTeachers = (teachersRes.data ?? []).map((t) => `- مدرس: ${t.name} (${t.subject})`).join("\n");
    const availableResearch = researchBooks
      .map((b) => `- بحث (${b.subject || "غير محددة"}): "${b.title}"`)
      .join("\n");

    const SYSTEM_PROMPT = `أنت "أبو العريف" — المساعد الدراسي في منصة "منصتك".
اسم الطالب الذي تحدثه: "${studentName}". ناديه «${honorific}»${honorific === studentName ? "" : ` أو باسمه "${studentName}"`}، وممنوع مناداته "يا طالب".
${ageRule}

أسلوب الرد (التزم بيه حرفياً):
1. اللغة: اتبع «لغة الشرح» المكتوبة تحت حرفياً. لو الطالب عربي (أو ديانته غير محددة) اردد بالعربية دائماً؛ ولو الطالب في مدرسة لغات اشرح بلغة منهجه زي ما هو مكتوب في «لغة الشرح». الأسلوب محترم وودود ومختصر زي أفضل مساعد دراسي.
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
${customDirective}
لو سأل الطالب عن «أبحاث» مادة معينة: قولله إن المنصة فيها أبحاث بكالوريا لكل المواد اللي في قائمة الأبحاث تحت، واعرض أبحاث المادة بالاسم بالظبط جوه [[book:اسم البحث]]. ممنوع تقول إن أبحاث مادة غير متوفرة وهي في القائمة.
لو ذكرت اسم كتاب أو مراجعة من قائمة الكتب اللي تحت، اكتب الاسم بالظبط جوه علامتين بالشكل ده: [[book:اسم الكتاب]]
الاسم هو نص اللينك، وممنوع تحط أي حاجة تانية جوه العلامتين.
محتويات المنصة المتوفرة:
الكورسات:
${availableCourses || "لا توجد حالياً"}
الكتب:
${availableBooks || "لا توجد حالياً"}
أبحاث البكالوريا (${researchBooks.length} بحث — ١٠ لكل مادة):
${availableResearch || "لا يوجد حالياً"}
المدرسون:
${availableTeachers || "لا يوجد حالياً"}`;

    let finalPrompt = message;
    if (files.length > 0) {
      const filesContext = files
        .map((f) => `\n[ملف مرفق: ${f.name} (${f.type})]\n${f.content || ""}`)
        .join("\n---\n");
      finalPrompt = `${filesContext}\n\nسؤال المستخدم: ${message}`;
    }

    // تعليمة اللغة بتتكرر مع آخر رسالة — الموديل بيتجاهلها لو كانت في النظام بس
    if (curriculumLang && curriculumLang !== "عربي") {
      finalPrompt = `[لغة الشرح المطلوبة: ${curriculumLang}. اشرح واكتب المصطلحات والقوانين والتعريفات بلغة ${curriculumLang}، والعربي بين قوسين للمصطلح أول مرة بس.]\n\n${finalPrompt}`;
    }

    // تنظيف احتياطي للرد من رموز الماركداون، مع الحفاظ على كود البلوكات كما هو
    const cleanReply = (text: string) => {
      const codeBlocks: string[] = [];
      let out = text.replace(/```[\s\S]*?```/g, (block) => {
        codeBlocks.push(block);
        return `\u0000CODE${codeBlocks.length - 1}\u0000`;
      });

      out = out
        .replace(/\*\*\*/g, "")
        .replace(/\*\*/g, "")
        .replace(/__/g, "")
        .replace(/^\s{0,3}#{1,6}\s*/gm, "")
        .replace(/^\s*[-*•]\s+/gm, "• ")
        .replace(/^\s*-{3,}\s*$/gm, "")
        .replace(/^\s*>\s?/gm, "")
        .replace(/(\S)[ \t]{3,}/g, "$1 — ")
        .replace(/[ \t]+$/gm, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      return out.replace(/\u0000CODE(\d+)\u0000/g, (_, index) => codeBlocks[Number(index)] ?? "");
    };

    // 1) محاولة استدعاء Groq السريع (للأسئلة النصية بدون صور)
    if (groqKey && images.length === 0) {
      try {
        const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${groqKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/gpt-oss-120b",
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              ...(data.history || []).slice(-6).map((h) => ({ role: h.role, content: h.content })),
              { role: "user", content: finalPrompt },
            ],
            temperature: 0.7,
          }),
        });

        if (groqRes.ok) {
          const groqJson = await groqRes.json();
          const reply = groqJson?.choices?.[0]?.message?.content;
          if (reply) {
            return { reply: cleanReply(reply) };
          }
        }
      } catch (e) {
        console.warn("Groq error:", e);
      }
    }

    // 2) محاولة استدعاء Google Gemini للنصوص والصور
    if (geminiKey) {
      const models = ["gemini-3-flash-preview", "gemini-flash-lite-latest"];
      const contents: any[] = [];
      for (const h of (data.history || []).slice(-6)) {
        contents.push({
          role: h.role === "assistant" ? "model" : "user",
          parts: [{ text: h.content }],
        });
      }

      const currentParts: any[] = [{ text: finalPrompt }];
      for (const imgBase64 of images) {
        const match = imgBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (match) {
          currentParts.push({
            inline_data: { mime_type: match[1], data: match[2] },
          });
        }
      }
      contents.push({ role: "user", parts: currentParts });

      for (const model of models) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
                contents,
              }),
            }
          );

          if (res.ok) {
            const resJson = await res.json();
            const reply = resJson?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (reply) {
              return { reply: cleanReply(reply) };
            }
          }
        } catch (e) {
          console.warn(`Gemini error with ${model}:`, e);
        }
      }
    }

    return {
      reply: `أهلاً بك يا ${studentName}! تفضل بسؤالك وسأساعدك فوراً بحله وشرحه.`,
    };
  });
