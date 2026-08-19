import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const addAdminSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(72),
  name: z.string().trim().min(1).max(100),
});

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Forbidden");
}

/** Grants admin role to an existing account, or creates the account then grants it. */
export const addAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => addAdminSchema.parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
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

    await supabaseAdmin.from("password_vault").insert({
      user_id: userId,
      name: data.name,
      email,
      password: data.password,
      source: existing ? "كلمة مرور مشرف (حساب موجود)" : "إنشاء مشرف",
    });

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

    return ids.map((id) => ({
      id,
      name: profiles?.find((p) => p.id === id)?.name || "مشرف",
      email: list?.users?.find((u) => u.id === id)?.email ?? "",
    }));
  });

/** Removes the admin role from a user (cannot remove yourself). */
export const removeAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    if (data.userId === context.userId) throw new Error("لا يمكنك إزالة نفسك");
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
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      password: data.password,
    });
    if (error) throw new Error(error.message);

    const { data: target } = await supabaseAdmin.auth.admin.getUserById(data.userId);
    const { data: prof } = await supabaseAdmin
      .from("profiles")
      .select("name, phone")
      .eq("id", data.userId)
      .maybeSingle();
    await supabaseAdmin.from("password_vault").insert({
      user_id: data.userId,
      name: prof?.name ?? "",
      email: target?.user?.email ?? "",
      phone: prof?.phone ?? null,
      password: data.password,
      source: "تغيير بواسطة مشرف",
    });
    return { ok: true };
  });

/** Permanently deletes a user account and its profile. */
export const deleteUserAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    if (data.userId === context.userId) throw new Error("لا يمكنك حذف حسابك");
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

const SUPER_ADMIN_EMAIL = "om22ar11mo@gmail.com";

function assertSuperAdmin(context: { claims: Record<string, any> }) {
  const email = String(context.claims?.email ?? "").toLowerCase();
  if (email !== SUPER_ADMIN_EMAIL) throw new Error("هذه الصفحة للأدمن الرئيسي فقط");
}

/** Saves a password created by the user themselves (called right after signup). */
export const recordMyPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        password: z.string().min(1).max(72),
        name: z.string().max(100).optional(),
        phone: z.string().max(30).optional(),
        source: z.string().max(30).default("signup"),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("password_vault").insert({
      user_id: context.userId,
      name: data.name ?? "",
      email: String((context.claims as any)?.email ?? ""),
      phone: data.phone ?? null,
      password: data.password,
      source: data.source,
    });
    return { ok: true };
  });

/** Full password history — main admin only. */
export const listPasswordVault = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    assertSuperAdmin(context as any);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("password_vault")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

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
