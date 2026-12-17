// تحويل لينك ملف خارجي (درايف/ميديا فاير) لروابط مشاهدة وتحميل.
// مشاهدة = تتقرأ جوّه المنصة، تحميل = تنزيل مباشر. لو التحويل مش ممكن، ما بنعملش زرار وهمي.
export type ExternalTargets = {
  kind: "drive-file" | "drive-folder" | "mediafire-file" | "mediafire-folder" | "other";
  /** لينك يتعرض جوّه المنصة (iframe) */
  embed?: string;
  /** لينك تحميل مباشر */
  download?: string;
  /** لينك يتفتح في تاب جديد لو مفيش عرض جوه المنصة */
  open?: string;
};

const DRIVE_ID = "[A-Za-z0-9_-]{10,}";

export function externalTargets(raw: string): ExternalTargets {
  const url = (raw || "").trim();
  if (!url) return { kind: "other" };

  const folder = url.match(new RegExp(`drive\\.google\\.com\\/drive\\/(?:u\\/\\d+\\/)?folders\\/(${DRIVE_ID})`));
  if (folder) {
    return { kind: "drive-folder", embed: `https://drive.google.com/embeddedfolderview?id=${folder[1]}#list` };
  }

  const file =
    url.match(new RegExp(`drive\\.google\\.com\\/file\\/d\\/(${DRIVE_ID})`)) ||
    url.match(new RegExp(`drive\\.google\\.com\\/open\\?id=(${DRIVE_ID})`)) ||
    url.match(new RegExp(`docs\\.google\\.com\\/[a-z]+\\/d\\/(${DRIVE_ID})`));
  if (file) {
    return {
      kind: "drive-file",
      embed: `https://drive.google.com/file/d/${file[1]}/preview`,
      download: `https://drive.google.com/uc?export=download&id=${file[1]}`,
    };
  }

  if (/mediafire\.com\/folder\//i.test(url)) return { kind: "mediafire-folder", open: url };
  if (/mediafire\.com\/file\//i.test(url)) return { kind: "mediafire-file", download: url };

  return { kind: "other", open: url };
}
