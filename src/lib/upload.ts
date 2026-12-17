import { supabase } from "@/integrations/supabase/client";
import { getPlatformUploadUrl } from "@/lib/api/storage.functions";

// Buckets that live on Cloudflare R2 (books, course videos, course materials).
// Anything else (avatars) stays on Supabase Storage.
const R2_BUCKETS = new Set(["books"]);

/**
 * Uploads a file with a REAL progress bar.
 * Uses a signed upload URL + XHR so we get upload progress events and can
 * stream large files without buffering them through the JS client.
 */
export async function uploadWithProgress(
  bucket: string,
  path: string,
  file: File,
  onProgress?: (percent: number) => void,
  opts?: { upsert?: boolean },
): Promise<void> {
  const onR2 = R2_BUCKETS.has(bucket);

  let uploadUrl: string;
  if (onR2) {
    uploadUrl = (await getPlatformUploadUrl({ data: { key: path } })).url;
  } else {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUploadUrl(path, { upsert: opts?.upsert ?? false });
    if (error || !data?.signedUrl) throw new Error(error?.message ?? "تعذّر تجهيز الرفع");
    uploadUrl = data.signedUrl;
  }

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl, true);
    if (!onR2) xhr.setRequestHeader("x-upsert", String(opts?.upsert ?? false));
    if (file.type) xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        let msg = `فشل الرفع (${xhr.status})`;
        try {
          const body = JSON.parse(xhr.responseText);
          if (body?.message) msg = body.message;
        } catch {
          /* ignore */
        }
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => reject(new Error("انقطع الاتصال أثناء الرفع"));
    xhr.ontimeout = () => reject(new Error("انتهت مهلة الرفع"));
    xhr.send(file);
  });
}

export function safeFileName(name: string) {
  const dot = name.lastIndexOf(".");
  const ext = dot > -1 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext ? `.${ext}` : ""}`;
}
