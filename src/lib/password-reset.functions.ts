import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { phoneToEmail } from "@/lib/consts";

/** إيميل الحساب الحقيقي اللي مالك الرقم — عشان اللينك يروح للحساب الصح.
 *  لو الرقم مش مربوط بحساب بنرجع لإيميل الرقم. */
export async function resolveAccountEmail(phone: string): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const clean = String(phone || "").replace(/\D/g, "");
  try {
    const { data: prof } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("phone", clean)
      .limit(1)
      .maybeSingle();
    if (prof?.id) {
      const { data: u } = await supabaseAdmin.auth.admin.getUserById(prof.id as string);
      const real = (u?.user?.email ?? "").trim();
      if (real) return real;
    }
  } catch {
    /* fallback below */
  }
  return phoneToEmail(clean);
}

const SITE = "https://www.mansitk.workers.dev";
/** أي طلب أقدم من كده بيتقفل تلقائيًا ومبيتبعتش. */
const EXPIRY_DAYS = 7;
const EXPIRED_NOTE = "طلب قديم — اتحل أو انتهت صلاحيته";
const ACTIVE_STATUSES = ["pending", "open", "link_ready"] as const;

/** يقفل الطلبات القديمة اللي عدّت المدة. بيرجّع عدد الصفوف المقفولة. */
export async function expireOldResetRequests() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const cutoff = new Date(Date.now() - EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabaseAdmin
    .from("password_reset_requests")
    .update({ status: "expired", note: EXPIRED_NOTE, recovery_link: null })
    .in("status", ["pending", "open", "link_ready", "failed", "no_account"])
    .lt("created_at", cutoff)
    .select("id");
  if (error) return { ok: false as const, expired: 0, error: error.message };
  return { ok: true as const, expired: (data ?? []).length };
}

const createSchema = z.object({
  name: z.string().trim().min(3).max(80),
  phone: z.string().trim().min(8).max(20),
  note: z.string().trim().max(300).optional(),
});

/**
 * الطالب بيبعت طلب استرجاع. مبنرجّعش أي توكن ولا لينك للمتصفح:
 * اللينك بيتولّد على السيرفر وبيتبعت على واتساب الرقم نفسه،
 * عشان محدش يقدر يسترجع حساب برقم مش بتاعه.
 */
export const createResetRequest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => createSchema.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const phone = data.phone.replace(/\s+/g, "");
    await expireOldResetRequests();
    // لو فيه طلب شغال لنفس الرقم، منعملش صف جديد
    const { data: active } = await supabaseAdmin
      .from("password_reset_requests")
      .select("id")
      .eq("phone", phone)
      .in("status", ACTIVE_STATUSES as unknown as string[])
      .limit(1)
      .maybeSingle();
    if (active?.id) return { ok: true as const };
    const { error } = await supabaseAdmin.from("password_reset_requests").insert({
      name: data.name,
      phone,
      note: data.note?.trim() || null,
      email: await resolveAccountEmail(phone),
      status: "pending",
    });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

const requestByEmailSchema = z.object({
  phone: z.string().trim().min(8).max(20),
  email: z.string().trim().email().max(120),
});

/** نورمّل الرقم لنفس صيغة التخزين: 11 رقم محلي. */
function normalizePhone(raw: string) {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("20") && d.length >= 12) d = d.slice(2);
  if (d.length === 10 && d.startsWith("1")) d = "0" + d;
  return d;
}

/**
 * الخطوة التانية في «نسيت كلمة السر»: بعد ما نتأكد إن الرقم مسجل، بناخد الإيميل
 * اللي المستخدم كتبه ونحفظه مع الطلب. اللينك بيتولّد على السيرفر (cron) وبيتبعت
 * على الإيميل ده — مش بيظهر في المتصفح.
 */
export const requestResetByEmail = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => requestByEmailSchema.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const phone = normalizePhone(data.phone);
    const email = data.email.trim().toLowerCase();
    const { data: profile, error: pErr } = await supabaseAdmin
      .from("profiles")
      .select("id, name")
      .eq("phone", phone)
      .limit(1)
      .maybeSingle();
    if (pErr) return { ok: false as const, error: "LOOKUP_FAILED" };
    if (!profile?.id) return { ok: false as const, error: "PHONE_NOT_REGISTERED" };

    await expireOldResetRequests();
    const { data: active } = await supabaseAdmin
      .from("password_reset_requests")
      .select("id")
      .eq("phone", phone)
      .in("status", ACTIVE_STATUSES as unknown as string[])
      .limit(1)
      .maybeSingle();
    if (active?.id) {
      const { error } = await supabaseAdmin
        .from("password_reset_requests")
        .update({ notify_email: email })
        .eq("id", active.id);
      if (error) return { ok: false as const, error: error.message };
      return { ok: true as const, reused: true };
    }

    const { error } = await supabaseAdmin.from("password_reset_requests").insert({
      name: (profile.name as string | null) || "طالب",
      phone,
      email: await resolveAccountEmail(phone),
      notify_email: email,
      status: "pending",
    });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const, reused: false };
  });

/** الـcron بينادي الدالة دي: بيولّد اللينكات للطلبات المعلّقة. */
export async function processPendingResetRequests() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await expireOldResetRequests();
  const { data: rows, error } = await supabaseAdmin
    .from("password_reset_requests")
    .select("id, phone, email, attempts")
    .in("status", ["pending", "open"])
    .order("created_at", { ascending: true })
    .limit(25);
  if (error) return { ok: false, error: error.message, processed: 0 };

  let ready = 0;
  let missing = 0;
  let failed = 0;
  for (const r of rows ?? []) {
    const email = (r.email as string | null) || phoneToEmail(String(r.phone));
    const { data: gen, error: genErr } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: `${SITE}/reset-password` },
    });
    if (genErr) {
      const notFound = /not found|user_not_found/i.test(genErr.message);
      await supabaseAdmin
        .from("password_reset_requests")
        .update({
          status: notFound ? "no_account" : "failed",
          attempts: ((r.attempts as number | null) ?? 0) + 1,
          last_error: genErr.message.slice(0, 300),
        })
        .eq("id", r.id);
      if (notFound) missing += 1;
      else failed += 1;
      continue;
    }
    const hashed = gen?.properties?.hashed_token;
    if (!hashed) {
      await supabaseAdmin
        .from("password_reset_requests")
        .update({ status: "failed", last_error: "no token", attempts: ((r.attempts as number | null) ?? 0) + 1 })
        .eq("id", r.id);
      failed += 1;
      continue;
    }
    await supabaseAdmin
      .from("password_reset_requests")
      .update({
        status: "link_ready",
        recovery_link: `${SITE}/reset-password?token_hash=${hashed}&type=recovery`,
        link_created_at: new Date().toISOString(),
        user_id: gen?.user?.id ?? null,
        attempts: ((r.attempts as number | null) ?? 0) + 1,
        last_error: null,
      })
      .eq("id", r.id);
    ready += 1;
  }
  return { ok: true, processed: (rows ?? []).length, ready, missing, failed };
}

/** الطلبات اللي اللينك بتاعها جاهز ولسه مبعوتش — بيسحبها اللي بيبعت الواتساب. */
export async function listResetOutbox() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await expireOldResetRequests();
  const { data, error } = await supabaseAdmin
    .from("password_reset_requests")
    .select("id, name, phone, recovery_link, link_created_at")
    .eq("status", "link_ready")
    .order("link_created_at", { ascending: true })
    .limit(20);
  if (error) return { ok: false as const, error: error.message, items: [] };
  return { ok: true as const, items: data ?? [] };
}

/** تأكيد إن الرسالة اتبعتت على واتساب. */
export async function ackResetSent(ids: string[]) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (ids.length === 0) return { ok: true as const, updated: 0 };
  const { error, count } = await supabaseAdmin
    .from("password_reset_requests")
    .update({ status: "sent" }, { count: "exact" })
    .in("id", ids)
    .eq("status", "link_ready");
  if (error) return { ok: false as const, error: error.message, updated: 0 };
  return { ok: true as const, updated: count ?? 0 };
}

/**
 * الأدمن: يولّد لينك استرجاع لطالب ويحطه في الطابور عشان يتبعت على واتسابه.
 * بيرجّع حالة بس — اللينك نفسه مبيطلعش لأي متصفح.
 */
export const adminSendResetLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        phone: z.string().trim().min(8).max(20),
        name: z.string().trim().max(80).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: role } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const phone = data.phone.replace(/\s+/g, "");
    const email = phoneToEmail(phone);

    const { data: gen, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: `${SITE}/reset-password` },
    });
    if (error) {
      const notFound = /not found|user_not_found/i.test(error.message);
      const { data: prev } = await supabaseAdmin
        .from("password_reset_requests")
        .select("id")
        .eq("phone", phone)
        .in("status", ACTIVE_STATUSES as unknown as string[])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (prev?.id) {
        await supabaseAdmin
          .from("password_reset_requests")
          .update({ status: notFound ? "no_account" : "failed", last_error: error.message.slice(0, 300) })
          .eq("id", prev.id);
      } else {
        await supabaseAdmin.from("password_reset_requests").insert({
          name: data.name || "—",
          phone,
          email,
          status: "pending",
          last_error: error.message.slice(0, 300),
        });
        const { data: row2 } = await supabaseAdmin
          .from("password_reset_requests")
          .select("id")
          .eq("phone", phone)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (row2?.id) {
          await supabaseAdmin
            .from("password_reset_requests")
            .update({ status: notFound ? "no_account" : "failed", last_error: error.message.slice(0, 300) })
            .eq("id", row2.id);
        }
      }
      return { ok: false as const, status: notFound ? "no_account" : "failed" };
    }

    const hashed = gen?.properties?.hashed_token ?? "";
    const link = `${SITE}/reset-password?token_hash=${hashed}&type=recovery`;

    await expireOldResetRequests();

    // لو فيه طلب شغال لنفس الرقم بنحدّثه بدل ما نعمل صف جديد
    const { data: existing } = await supabaseAdmin
      .from("password_reset_requests")
      .select("id")
      .eq("phone", phone)
      .in("status", ACTIVE_STATUSES as unknown as string[])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let rowId = existing?.id as string | undefined;
    if (!rowId) {
      // الصف بيتعمل أول بـpending (الـtrigger بيفرض القيمة)
      const { data: created, error: insErr } = await supabaseAdmin
        .from("password_reset_requests")
        .insert({ name: data.name || "—", phone, email, status: "pending" })
        .select("id")
        .single();
      if (insErr || !created) return { ok: false as const, status: "failed" };
      rowId = created.id;
    }

    await supabaseAdmin
      .from("password_reset_requests")
      .update({
        status: "link_ready",
        recovery_link: link,
        link_created_at: new Date().toISOString(),
        user_id: gen?.user?.id ?? null,
        last_error: null,
        ...(data.name ? { name: data.name } : {}),
      })
      .eq("id", rowId);

    await supabaseAdmin.from("activity").insert({
      user_id: context.userId,
      event: "توليد لينك استرجاع",
      detail: `${phone} · ${rowId}`,
    });

    return { ok: true as const, status: "link_ready", reused: Boolean(existing?.id) };
  });

/**
 * زرار واتساب في لوحة الإدارة: بيرجّع لينك wa.me جاهز فيه الرسالة واللينك.
 * - للأدمن بس.
 * - اللينك بيتقرأ من السيرفر بمفتاح الخدمة (مش من المتصفح)، وبيتبعت للأدمن
 *   لحظة الضغط بس، ومش بيرجع في قائمة الطلبات.
 * - لو اللينك قديم/مش جاهز/مبعوت قبل كده، مبنرجّعش لينك خالص.
 */
export const adminResetWhatsAppUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: role } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("password_reset_requests")
      .select("id, phone, recovery_link, link_created_at, status")
      .eq("id", data.id)
      .maybeSingle();
    if (error) return { ok: false as const, reason: "error" as const };
    if (!row?.recovery_link || row.status !== "link_ready" || !row.link_created_at) {
      return { ok: false as const, reason: "no_link" as const };
    }
    const ageMs = Date.now() - new Date(row.link_created_at).getTime();
    if (!Number.isFinite(ageMs) || ageMs > 24 * 60 * 60 * 1000) {
      return { ok: false as const, reason: "expired" as const };
    }

    let digits = String(row.phone ?? "").replace(/\D/g, "");
    if (digits.startsWith("00")) digits = digits.slice(2);
    if (!digits.startsWith("20")) {
      digits = digits.startsWith("0") ? `20${digits.slice(1)}` : digits.length === 10 ? `20${digits}` : digits;
    }
    const text =
      "أهلاً 👋 ده لينك استرجاع كلمة السر بتاعك على منصة منصتك. " +
      `اللينك صالح لفترة محدودة — استخدمه على طول:\n${row.recovery_link}`;
    return {
      ok: true as const,
      url: `https://wa.me/${digits}?text=${encodeURIComponent(text)}`,
    };
  });

/** بيولّد كلمة سر مقروءة: حروف وأرقام من غير المتشابهة (0/O, 1/l/I). */
function makeReadablePassword(length = 10): string {
  const letters = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    // ٣ أرقام و٧ حروف بالتقريب، وبنخلط بينهم
    const useDigit = i % 3 === 2;
    const alphabet = useDigit ? digits : letters;
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

/**
 * توليد كلمة سر لطالب موجود (بالرقم). للأدمن فقط.
 * مبنعملش حساب جديد لو الرقم مش مسجّل — بنرجّع سبب واضح.
 */
export const adminGenerateStudentPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        name: z.string().trim().max(80).optional(),
        phone: z.string().trim().min(8).max(20),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: role } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const phone = data.phone.replace(/\D/g, "");
    if (!phone) return { ok: false as const, reason: "bad_phone" as const };

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, name, phone")
      .eq("phone", phone)
      .maybeSingle();
    if (!profile?.id) return { ok: false as const, reason: "no_account" as const };

    const password = makeReadablePassword(10);
    const { error } = await supabaseAdmin.auth.admin.updateUserById(profile.id, { password });
    if (error) return { ok: false as const, reason: "update_failed" as const };

    await supabaseAdmin
      .from("activity")
      .insert({
        user_id: context.userId,
        event: "ولّد كلمة سر",
        detail: `${profile.name ?? data.name ?? ""} — ${phone}`.trim(),
      })
      .then(() => undefined, () => undefined);

    const intl = phone.startsWith("20") ? phone : phone.startsWith("0") ? `20${phone.slice(1)}` : `20${phone}`;
    const text =
      `أهلاً ${profile.name || data.name || ""} 👋\n` +
      `كلمة السر بتاعتك على منصة منصتك هي: ${password}\n` +
      `تقدر تغيّرها بعد ما تدخل من «حسابي».\n` +
      `لو مش إنت اللي طلبتها، كلّمنا على واتساب.`;
    return {
      ok: true as const,
      password,
      name: profile.name ?? data.name ?? "",
      phone,
      url: `https://wa.me/${intl}?text=${encodeURIComponent(text)}`,
    };
  });

/**
 * توليد لينك استرجاع من لوحة الإدارة بمدة صلاحية يختارها الأدمن (بالساعات).
 * Supabase نفسه بيخلي أقصى مدة ٢٤ ساعة (إعداد المشروع)، فالأدمن يقدر يقصّر بس
 * مش يطوّل. المدة بتتحط في اللينك نفسه (&exp=) والتطبيق بيرفضه بعدها.
 */
export const adminGenerateResetLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        name: z.string().trim().max(80).optional(),
        phone: z.string().trim().min(8).max(20),
        hours: z.number().int().min(1).max(24),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: role } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const phone = data.phone.replace(/\D/g, "");
    const email = phoneToEmail(phone);

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, name, phone")
      .eq("phone", phone)
      .maybeSingle();
    if (!profile?.id) return { ok: false as const, reason: "no_account" as const };

    const { data: gen, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: `${SITE}/reset-password` },
    });
    const hashed = gen?.properties?.hashed_token;
    if (error || !hashed) return { ok: false as const, reason: "generate_failed" as const };

    const expiresAt = Date.now() + data.hours * 60 * 60 * 1000;
    const link = `${SITE}/reset-password?token_hash=${hashed}&type=recovery&exp=${expiresAt}`;

    await supabaseAdmin.from("password_reset_requests").insert({
      name: profile.name || data.name || "طالب",
      phone,
      status: "link_ready",
      user_id: profile.id,
      email,
      recovery_link: link,
      link_created_at: new Date().toISOString(),
      attempts: 1,
      note: `لينك من لوحة الإدارة — صالح ${data.hours} ساعة`,
    });

    const intl = phone.startsWith("20") ? phone : phone.startsWith("0") ? `20${phone.slice(1)}` : `20${phone}`;
    const text =
      `أهلاً ${profile.name || data.name || ""} 👋\n` +
      `ده لينك استرجاع كلمة السر بتاعك على منصة منصتك. ` +
      `اللينك صالح ${data.hours} ساعة:\n${link}`;
    return {
      ok: true as const,
      link,
      hours: data.hours,
      expiresAt,
      name: profile.name || data.name || "",
      phone,
      url: `https://wa.me/${intl}?text=${encodeURIComponent(text)}`,
    };
  });
