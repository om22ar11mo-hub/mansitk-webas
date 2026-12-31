// أدوات أكواد استعادة كلمة السر من التطبيق: توليد، تشفير، ومقارنة.
// الكود نفسه مبيتخزنش أبدًا — بنخزّن HMAC-SHA256 بمفتاح سري على السيرفر.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

const PEPPER =
  process.env.RESET_CODE_PEPPER ||
  process.env.CRON_SECRET ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  "mansitk-reset";

export const CODE_TTL_MINUTES = 10;
export const CODE_MAX_ATTEMPTS = 5;
export const CODE_RESEND_SECONDS = 60;
export const CODE_HOURLY_LIMIT = 5;

export function generateCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashCode(userId: string, identifier: string, code: string): string {
  return createHmac("sha256", PEPPER).update(`${userId}:${identifier}:${code}`).digest("hex");
}

export function sameHash(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function maskEmail(email: string): string {
  const [name, domain] = String(email || "").split("@");
  if (!domain) return "•••";
  const head = name.slice(0, 1);
  return `${head}${"*".repeat(Math.max(2, Math.min(6, name.length - 1)))}@${domain}`;
}

export function normalizePhone(raw: string): string {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("20") && d.length >= 12) d = d.slice(2);
  if (d.length === 10 && d.startsWith("1")) d = "0" + d;
  return d;
}

export type ResetAccount = {
  userId: string;
  name: string | null;
  email: string;
};

/**
 * بيدوّر على الحساب بالرقم أو بالإيميل ويرجّع الإيميل المتحقق بس.
 * kind: "not_found" | "no_verified_email" | "ok"
 */
export async function resolveResetAccount(
  identifier: string,
): Promise<
  | { kind: "not_found" }
  | { kind: "no_verified_email" }
  | { kind: "ok"; account: ResetAccount }
> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const raw = String(identifier || "").trim().toLowerCase();
  if (!raw) return { kind: "not_found" };

  const phone = normalizePhone(raw);
  const isPhone = /^01\d{9}$/.test(phone);
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw);
  if (!isPhone && !isEmail) return { kind: "not_found" };

  let query = supabaseAdmin.from("profiles").select("id, name, notify_email, notify_email_verified_at");
  query = isPhone ? query.eq("phone", phone) : query.ilike("notify_email", raw);
  const { data: profile } = await query.limit(1).maybeSingle();
  if (!profile?.id) return { kind: "not_found" };

  const verified = Boolean(profile.notify_email_verified_at);
  const email = String(profile.notify_email || "").trim().toLowerCase();
  if (!verified || !email) return { kind: "no_verified_email" };

  return {
    kind: "ok",
    account: { userId: String(profile.id), name: (profile.name as string | null) ?? null, email },
  };
}

/** الإيميل اللي بنستخدمه كمفتاح للكود: الإيميل المتحقق لو الإدخال إيميل، وإلا الرقم. */
export function identifierKey(identifier: string): string {
  const raw = String(identifier || "").trim().toLowerCase();
  const phone = normalizePhone(raw);
  return /^01\d{9}$/.test(phone) ? phone : raw;
}
