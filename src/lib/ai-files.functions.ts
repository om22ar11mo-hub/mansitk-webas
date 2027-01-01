// ملفات مرفقات أبو العريف (المرحلة ٢): ترفع على R2 تحت مسار خاص بكل طالب
// (ai/<userId>/...) بدل ما تتحول base64 في المتصفح. كده الملف بيبقى له لينك
// مؤقت يتفتح بأي برنامج، ويتحذف من البكت لو الطالب مسحه.
import { createServerFn } from "@tanstack/react-start";
import { assertOwnAiKey } from "@/lib/r2-keys";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { deleteR2Object, presignR2Url } from "./r2.server";

const keySchema = z.object({
  key: z.string().trim().min(1).max(512),
});

function assertOwnKey(key: string, userId: string) {
  assertOwnAiKey(key, userId);
}

export const getAiUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(keySchema)
  .handler(async ({ data, context }) => {
    const { userId } = context;
    assertOwnKey(data.key, userId);
    return {
      url: await presignR2Url(data.key, { method: "PUT", expiresInSeconds: 60 * 30 }),
    };
  });

export const getAiFileUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(keySchema.extend({ downloadName: z.preprocess((v) => (typeof v === "string" ? v.trim().slice(0, 200) : v), z.string().max(200).optional()) }))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    assertOwnKey(data.key, userId);
    return {
      url: await presignR2Url(data.key, {
        method: "GET",
        expiresInSeconds: 60 * 60,
        downloadName: data.downloadName,
      }),
    };
  });

export const deleteAiFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(keySchema)
  .handler(async ({ data, context }) => {
    const { userId } = context;
    assertOwnKey(data.key, userId);
    return deleteR2Object(data.key);
  });
