import { supabase } from "@/integrations/supabase/client";

/** روابط مؤقتة للملفات المخزنة داخل المنصة (فيديوهات ومرفقات الكورسات). */
export async function signedUrl(path: string, seconds = 60 * 60 * 6, download?: string) {
  if (/^https?:\/\//.test(path)) return path;
  const { data, error } = await supabase.storage
    .from("books")
    .createSignedUrl(path, seconds, download ? { download } : undefined);
  if (error || !data?.signedUrl) throw new Error(error?.message ?? "تعذّر فتح الملف");
  return data.signedUrl;
}
