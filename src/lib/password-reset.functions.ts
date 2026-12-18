import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { phoneToEmail } from "@/lib/consts";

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
      email: phoneToEmail(phone),
      status: "pending",
    });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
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
