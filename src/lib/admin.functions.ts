import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const addAdminByPhoneSchema = z.object({
  phone: z.string().trim().regex(/^0\d{10}$/),
  name: z.string().trim().max(100).optional(),
  password: z.string().min(6).max(72).optional(),
});

const setAdminAccessSchema = z.object({
  userId: z.string().uuid(),
  isAdmin: z.boolean(),
  password: z.string().min(6).max(72).optional(),
});

/** الدور اللي بيدّي صلاحية صاحب المنصة — من app_metadata على السيرفر. */
const OWNER_ROLE = "super_admin";

/** أيديهات الحسابات اللي معاها دور صاحب المنصة (بتتقرأ من auth.users مش من البروفايل). */
function ownerIdsFrom(users: { id: string; app_metadata?: Record<string, unknown> }[] | undefined) {
  return new Set(
    (users ?? [])
      .filter((u) => String(u.app_metadata?.["role"] ?? "") === OWNER_ROLE)
      .map((u) => u.id),
  );
}

const PHONE_RE = /^01\d{9}$/;

/** رقم موبايل بصيغة موحّدة (01xxxxxxxxx) — أو "" لو مش رقم. */
function normalizePhone(phone: string | null | undefined) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  const local = digits.startsWith("20") ? `0${digits.slice(2)}` : digits;
  return PHONE_RE.test(local) ? local : "";
}

async function profileRow(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("phone, name, banned")
    .eq("id", userId)
    .maybeSingle();
  return (data ?? null) as { phone: string | null; name: string | null; banned: boolean | null } | null;
}

/**
 * بوابة الإشراف: الدور بيتقرأ من الداتابيز (user_roles) على السيرفر — مش من
 * العميل — وكمان الحساب لازم يكون مسجّل برقم موبايل ومش معلّق.
 * يعني مفيش حساب إيميل بس (من غير رقم) يقدر يخش لوحة الإدارة.
 */
async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error || !data) throw new Error("Forbidden");
  // الدور لوحده هو الصلاحية — مفيش أي شرط على رقم الموبايل أو شكل الإيميل.
  const prof = await profileRow(context.userId);
  if (prof?.banned) throw new Error("Forbidden");
}

/** صاحب المنصة بس — نفس الفحص المركزي اللي بوابة /admin بتستخدمه. */
async function isOwnerUser(userId: string) {
  const { isOwnerUser: shared } = await import("@/lib/owner-dashboard.server");
  return shared(userId);
}

async function assertOwner(context: { supabase: any; userId: string }) {
  await assertAdmin(context);
  if (!(await isOwnerUser(context.userId))) throw new Error("Forbidden — owner only");
}

/**
 * يدّي دور الإشراف لحساب بالرقم — أو يعمل الحساب الأول لو مش موجود.
 * الباسورد اختياري: لو الحساب موجود وسايبه فاضي، باسورده القديم بيفضل زي ما هو.
 */
export const addAdminByPhone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => addAdminByPhoneSchema.parse(data))
  .handler(async ({ data, context }) => {
    await assertOwner(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const phone = normalizePhone(data.phone);
    if (!phone) throw new Error("اكتب رقم موبايل صح (11 رقم يبدأ بـ 01)");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, name")
      .eq("phone", phone)
      .maybeSingle();

    let userId = (profile as { id: string } | null)?.id ?? null;

    if (!userId) {
      if (!data.password) throw new Error("الحساب مش موجود — اكتب باسورد عشان نعمله حساب جديد");
      const email = `s${phone}@ibda2.app`;
      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: data.password,
        email_confirm: true,
        user_metadata: { name: data.name ?? "", phone },
      });
      if (createErr || !created.user) throw new Error(createErr?.message ?? "تعذّر إنشاء الحساب");
      userId = created.user.id;
      await supabaseAdmin
        .from("profiles")
        .upsert({ id: userId, name: data.name ?? "", phone }, { onConflict: "id" });
    } else {
      if (data.password) {
        const { error: pwErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
          password: data.password,
        });
        if (pwErr) throw new Error(pwErr.message);
      }
      if (data.name?.trim()) {
        await supabaseAdmin.from("profiles").update({ name: data.name.trim() }).eq("id", userId);
      }
    }

    const { error: roleErr } = await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: userId, role: "admin" }, { onConflict: "user_id,role" });
    if (roleErr) throw new Error(roleErr.message);

    return { ok: true, userId, phone };
  });

/**
 * «الحساب ده يخش أدمن؟» — نعم/لأ لحساب موجود، مع اختيار باسورد أو من غير باسورد.
 */
export const setAdminAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => setAdminAccessSchema.parse(data))
  .handler(async ({ data, context }) => {
    await assertOwner(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.userId === context.userId && !data.isAdmin) {
      throw new Error("مينفعش تشيل الإشراف من نفسك");
    }
    if (!data.isAdmin && (await isOwnerUser(data.userId))) throw new Error("SUPER_ADMIN_PROTECTED");

    if (data.isAdmin) {
      const prof = await profileRow(data.userId);
      if (!prof || !normalizePhone(prof.phone)) {
        throw new Error("الحساب ده مش مسجّل برقم موبايل — الإشراف بالأرقام بس");
      }
      if (data.password) {
        const { error: pwErr } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
          password: data.password,
        });
        if (pwErr) throw new Error(pwErr.message);
      }
      const { error: roleErr } = await supabaseAdmin
        .from("user_roles")
        .upsert({ user_id: data.userId, role: "admin" }, { onConflict: "user_id,role" });
      if (roleErr) throw new Error(roleErr.message);
      return { ok: true, isAdmin: true };
    }

    const { error } = await supabaseAdmin
      .from("user_roles")
      .delete()
      .eq("user_id", data.userId)
      .eq("role", "admin");
    if (error) throw new Error(error.message);
    return { ok: true, isAdmin: false };
  });

/** Lists all admins (id, name, phone, email) for the moderators panel. */
export const listAdmins = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: roles } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");
    const ids = (roles ?? []).map((r) => r.user_id);
    if (ids.length === 0) return [] as { id: string; name: string; email: string }[];

    const { data: list } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const { data: profiles } = await supabaseAdmin.from("profiles").select("id, name").in("id", ids);
    const ownerIds = ownerIdsFrom(list?.users as { id: string; app_metadata?: Record<string, unknown> }[]);

    return ids
      .map((id) => {
        const phone = normalizePhone(profiles?.find((p) => p.id === id)?.phone);
        return {
          id,
          name: profiles?.find((p) => p.id === id)?.name || "مشرف",
          phone,
          email: list?.users?.find((u) => u.id === id)?.email ?? "",
          isOwner: ownerIds.has(id),
        };
      })
      .sort((a, b) => Number(b.isOwner) - Number(a.isOwner));
  });

/** Removes the admin role from a user (cannot remove yourself). */
export const removeAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertOwner(context);
    if (data.userId === context.userId) throw new Error("لا يمكنك إزالة نفسك");
    if (await isOwnerUser(data.userId)) throw new Error("SUPER_ADMIN_PROTECTED");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("user_roles")
      .delete()
      .eq("user_id", data.userId)
      .eq("role", "admin");
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Full student directory for the admin panel: profile + email + last sign-in. */
export const listStudentAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [{ data: profiles }, { data: roles }, { data: list }] = await Promise.all([
      supabaseAdmin.from("profiles").select("*").order("created_at", { ascending: false }),
      supabaseAdmin.from("user_roles").select("user_id, role"),
      supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);

    const adminIds = new Set((roles ?? []).filter((r) => r.role === "admin").map((r) => r.user_id));
    const ownerIds = ownerIdsFrom(list?.users as { id: string; app_metadata?: Record<string, unknown> }[]);

    return (profiles ?? []).map((p) => {
      const u = list?.users?.find((x) => x.id === p.id);
      return {
        id: p.id,
        name: p.name,
        phone: p.phone,
        grade: p.grade,
        track: p.track,
        study_path: p.study_path,
        elective: p.elective,
        governorate: p.governorate,
        city: p.city,


        avatar_url: p.avatar_url,
        banned: p.banned,
        created_at: p.created_at,
        email: u?.email ?? "",
        last_sign_in_at: u?.last_sign_in_at ?? null,
        isAdmin: adminIds.has(p.id),
        isOwner: ownerIds.has(p.id),
      };
    });
  });

/** Sets a new password for a user (admins cannot read existing passwords — they are hashed). */
export const setUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ userId: z.string().uuid(), password: z.string().min(6).max(72) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    // باسورد صاحب المنصة مينفعش يتغيّر من أدمن تاني.
    if (await isOwnerUser(data.userId)) {
      if (data.userId !== context.userId) throw new Error("SUPER_ADMIN_PROTECTED");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      password: data.password,
    });
    if (error) throw new Error(error.message);

    return { ok: true };
  });

/** Permanently deletes a user account and its profile. */
export const deleteUserAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    if (data.userId === context.userId) throw new Error("لا يمكنك حذف حسابك");
    if (await isOwnerUser(data.userId)) throw new Error("SUPER_ADMIN_PROTECTED");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
    await supabaseAdmin.from("profiles").delete().eq("id", data.userId);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Activity log of all moderators — visible to the main admin. */
export const listAdminActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: roles } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");
    const ids = (roles ?? []).map((r) => r.user_id);
    if (ids.length === 0) return [] as { id: string; name: string; email: string; event: string; detail: string | null; created_at: string }[];

    const [{ data: rows }, { data: profiles }, { data: list }] = await Promise.all([
      supabaseAdmin
        .from("activity")
        .select("*")
        .in("user_id", ids)
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin.from("profiles").select("id, name").in("id", ids),
      supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);

    return (rows ?? []).map((r) => ({
      id: r.id,
      name: profiles?.find((p) => p.id === r.user_id)?.name ?? "مشرف",
      email: list?.users?.find((u) => u.id === r.user_id)?.email ?? "",
      event: r.event,
      detail: r.detail,
      created_at: r.created_at,
    }));
  });



/* ------------------------------------------------------------------ */
/* Password vault (main admin only) + chat moderation                  */
/* ------------------------------------------------------------------ */

/** Deletes every message in the public chat room. */
export const clearChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("chat_messages")
      .delete()
      .not("id", "is", null);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** بيانات الطالب الجديدة في لوحة الأدمن: السن والديانة واللغة + المواد ورسايل الشات والتحذيرات. */
export const studentExtra = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [prof, chats, msgs, warns] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("grade, track, study_path, elective, curriculum_lang, religion, age")
        .eq("id", data.userId)
        .maybeSingle(),
      supabaseAdmin.from("subject_chats").select("subject, created_at").eq("user_id", data.userId).order("created_at"),
      supabaseAdmin
        .from("subject_chat_messages")
        .select("subject, role, text, created_at")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(30),
      supabaseAdmin
        .from("ai_warnings")
        .select("subject, created_at")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    return {
      profile: prof.data ?? null,
      subjects: (chats.data ?? []) as { subject: string; created_at: string }[],
      messages: (msgs.data ?? []) as { subject: string; role: string; text: string; created_at: string }[],
      warnings: (warns.data ?? []) as { subject: string; created_at: string }[],
    };
  });
