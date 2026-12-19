/**
 * تذكرة مؤقتة لملف الكتاب: بتتولّد على السيرفر للطالب المسجّل بس،
 * وصلاحيتها دقايق قليلة، عشان محدش ياخد الملف من لينك مباشر من غير حساب.
 */
import crypto from "node:crypto";

const TTL_SECONDS = 10 * 60;

function secret(): string {
  const value =
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_URL ||
    "";
  if (!value) throw new Error("مفيش مفتاح لتوقيع روابط الملفات");
  return value;
}

function sign(slug: string, exp: number): string {
  return crypto.createHmac("sha256", secret()).update(`${slug}:${exp}`).digest("hex");
}

/** تذكرة صالحة ١٠ دقايق للملف ده. */
export function createFileTicket(slug: string): { t: string; exp: number } {
  const exp = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  return { t: sign(slug, exp), exp };
}

/** بيتأكد إن التذكرة صالحة ولسه في وقتها. */
export function verifyFileTicket(slug: string, token: string | null, exp: string | null): boolean {
  if (!token || !exp) return false;
  const expNum = Number(exp);
  if (!Number.isFinite(expNum)) return false;
  if (expNum < Math.floor(Date.now() / 1000)) return false;
  const expected = sign(slug, expNum);
  if (expected.length !== token.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(token));
  } catch {
    return false;
  }
}
