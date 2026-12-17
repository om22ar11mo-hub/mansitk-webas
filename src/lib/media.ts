import { getPlatformFileUrl } from "@/lib/api/storage.functions";

/** روابط مؤقتة للملفات المخزنة داخل المنصة (كتب، فيديوهات ومرفقات الكورسات). */
export async function signedUrl(path: string, seconds = 60 * 60 * 6, download?: string) {
  if (/^https?:\/\//.test(path)) return path;
  const { url } = await getPlatformFileUrl({
    data: { key: path, expiresInSeconds: seconds, downloadName: download },
  });
  return url;
}
