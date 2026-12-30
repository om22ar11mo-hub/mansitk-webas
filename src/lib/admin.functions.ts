import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const addAdminSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(72),
  name: z.string().trim().min(1).max(100),
});

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error || !data) throw new Error("Forbidden");
}

// حساب المالك الأساسي — الحساب اللي بيدير كل الأدمنز. مينفعش يتغيّر باسورده
// أو صلاحياته من أدمن تاني.
const SUPER_ADMIN_EMAIL = (process.env["SUPER_ADMIN_EMAIL"] ?? "om22ar11mo@gmail.com").toLowerCase();

async function isSuperAdminUser(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
  return (data?.user?.email ?? "").toLowerCase() === SUPER_ADMIN_EMAIL;
}

async function assertSuperAdmin(context: { supabase: any; userId: string }) {
  await assertAdmin(context);
  if (!(await isSuperAdminUser(context.userId))) throw new Error("Forbidden — super admin only");
}

/** Grants admin role to an existing account, or creates the account then grants it. */
export const addAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => addAdminSchema.parse(data))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const email = data.email.toLowerCase();
    let userId: string | null = null;

    const { data: list } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const existing = list?.users?.find((u) => u.email?.toLowerCase() === email);
    if (existing) {
      userId = existing.id;
    } else {
      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: data.password,
        email_confirm: true,
        user_metadata: { name: data.name },
      });
      if (createErr || !created.user) throw new Error(createErr?.message ?? "تعذّر إنشاء الحساب");
      userId = created.user.id;
    }

    await supabaseAdmin
      .from("profiles")
      .upsert({ id: userId, name: data.name }, { onConflict: "id" });

    const { error: roleErr } = await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: userId, role: "admin" }, { onConflict: "user_id,role" });
    if (roleErr) throw new Error(roleErr.message);

    return { ok: true, userId };
  });

/** Lists all admins (id, name, email) for the moderators panel. */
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

    return ids
      .map((id) => ({
        id,
        name: profiles?.find((p) => p.id === id)?.name || "مشرف",
        email: list?.users?.find((u) => u.id === id)?.email ?? "",
      }))
      .sort((a, b) => Number(b.email.toLowerCase() === SUPER_ADMIN_EMAIL) - Number(a.email.toLowerCase() === SUPER_ADMIN_EMAIL));
  });

/** Removes the admin role from a user (cannot remove yourself). */
export const removeAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    if (data.userId === context.userId) throw new Error("لا يمكنك إزالة نفسك");
    if (await isSuperAdminUser(data.userId)) throw new Error("SUPER_ADMIN_PROTECTED");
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
    // باسورد الـsuper admin مينفعش يتغيّر إلا منه هو شخصيًا.
    if (await isSuperAdminUser(data.userId)) {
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
    if (await isSuperAdminUser(data.userId)) throw new Error("SUPER_ADMIN_PROTECTED");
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
