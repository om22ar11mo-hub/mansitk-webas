// فحص لينك ملف خارجي (درايف/ميديا فاير) قبل ما نودّي الطالب عليه.
// ملفات المدرسين على درايف بتتمسح مع الوقت، فلما اللينك يبقى ميت بنقول للطالب
// «الملف مش متاح دلوقتي» بدل ما نفتحله صفحة خطأ. الفحص على السيرفر لأن
// المتصفح ما يقدرش يشوف حالة لينك خارجي (CORS).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const checkExternalLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ url: z.string().trim().min(8).max(2048) }).parse(d))
  .handler(async ({ data }) => {
    const target = data.url;
    // ملف درايف: بنسأل رابط التحميل المباشر، لأنه بيرجّع 404 لو الملف متمسوح.
    const drive = target.match(/drive\.google\.com\/file\/d\/([^/?#]+)/);
    const probe = drive ? `https://drive.google.com/uc?export=download&id=${drive[1]}` : target;
    try {
      const res = await fetch(probe, {
        method: "GET",
        redirect: "follow",
        headers: {
          Range: "bytes=0-0",
          "User-Agent": "Mozilla/5.0 (compatible; MansitkLinkCheck/1.0)",
        },
        signal: AbortSignal.timeout(8000),
      });
      return { ok: res.status < 400, status: res.status };
    } catch {
      return { ok: false, status: 0 };
    }
  });
