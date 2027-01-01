import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { deleteR2Object, presignR2Url } from "../r2.server";

// Platform files (books, course videos, course materials) live in the Cloudflare
// R2 bucket, not in Supabase Storage. These server functions hand the browser a
// short-lived signed URL so a file never passes through the app server and the
// bucket stays private. Avatars are still on Supabase Storage.

// اسم التحميل بيتبني من عنوان الملف، وعناوين الأبحاث الطويلة بتعدّي ٢٠٠ حرف
// فكان التحقق بيرفض الطلب كله والكتاب ما يفتحش. بنقصّه بدل ما نرفض.
const downloadNameSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().slice(0, 200) : v),
  z.string().min(1).max(200).optional(),
);

const keySchema = z.object({
  key: z.string().trim().min(1).max(1024),
  downloadName: downloadNameSchema,
  expiresInSeconds: z.number().int().min(60).max(60 * 60 * 24 * 7).optional(),
});

// Read: any signed-in user, but only for a key that a row the caller can see
// actually points at (books.file_url, materials.file_url, videos.url). The
// lookups run with the caller's own session, so RLS decides what exists.
export const getPlatformFileUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(keySchema)
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const key = data.key;

    const [book, material, video] = await Promise.all([
      supabase.from("books").select("id").eq("file_url", key).limit(1),
      supabase.from("materials").select("id").eq("file_url", key).limit(1),
      supabase
        .from("videos")
        .select("id")
        .eq("url", key)
        .eq("kind", "file")
        .limit(1),
    ]);

    const known = Boolean(book.data || material.data || video.data);
    if (!known) throw new Error("الملف غير موجود");

    return {
      url: await presignR2Url(key, {
        method: "GET",
        expiresInSeconds: data.expiresInSeconds ?? 60 * 60,
        downloadName: data.downloadName,
      }),
    };
  });

// Write: admins only. The browser PUTs the file straight to R2 with the
// returned URL (see src/lib/upload.ts), then inserts the row itself.
export const getPlatformUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(keySchema.omit({ downloadName: true, expiresInSeconds: true }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: roleCheck, error } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!roleCheck) throw new Error("غير مصرح لك برفع الملفات");

    return {
      url: await presignR2Url(data.key, { method: "PUT", expiresInSeconds: 900 }),
    };
  });

// Delete: admins only. Used when an admin removes a book, material or video so
// the object does not stay orphaned in the bucket.
export const deletePlatformFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(keySchema.omit({ downloadName: true, expiresInSeconds: true }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: roleCheck, error } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!roleCheck) throw new Error("غير مصرح لك بحذف الملفات");

    return deleteR2Object(data.key);
  });
