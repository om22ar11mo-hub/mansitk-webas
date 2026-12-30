// أرقام صاحب المنصة — الحساب والتحقق من الرقم على السيرفر.
import { createClient } from "@supabase/supabase-js";

const OWNER_PHONE = String(process.env["SUPER_ADMIN_PHONE"] ?? "01552003888").replace(/\D/g, "");
/** للتشخيص بس: آخر ٤ أرقام من رقم صاحب المنصة اللي السيرفر شايفه. */
export const OWNER_PHONE_DEBUG = OWNER_PHONE;

function normalizePhone(phone: string | null | undefined) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  const local = digits.startsWith("20") ? `0${digits.slice(2)}` : digits;
  return /^01\d{9}$/.test(local) ? local : "";
}

/** بيرجّع userId لو التوكن سليم، أو null. */
export async function userIdFromRequest(request: Request): Promise<string | null> {
  try {
    const SUPABASE_URL = process.env.SUPABASE_URL;
    const KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
    const token = (request.headers.get("authorization") || "").replace("Bearer ", "").trim();
    if (!SUPABASE_URL || !KEY || !token) return null;
    // توكن مش JWT أصلاً → غير مصرح، مش خطأ سيرفر
    if (token.split(".").length !== 3) return null;
    const supabase = createClient(SUPABASE_URL, KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.auth.getClaims(token);
    if (error) return null;
    const uid = (data?.claims as { sub?: string } | undefined)?.sub ?? null;
    return uid;
  } catch {
    return null;
  }
}

export type OwnerMatch = {
  owner: boolean;
  via: "profile-phone" | "auth-phone" | "auth-email" | "none";
  authEmail: string;
  authPhoneLen: number;
  err: string | null;
};

/** فحص ملكية الحساب بالكامل من السيرفر، وبيرجّع كمان سبب النتيجة للتشخيص. */
export async function ownerMatch(userId: string): Promise<OwnerMatch> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const out: OwnerMatch = { owner: false, via: "none", authEmail: "", authPhoneLen: 0, err: null };
  try {
    const { data } = await supabaseAdmin.from("profiles").select("phone").eq("id", userId).maybeSingle();
    if (normalizePhone((data as { phone?: string | null } | null)?.phone) === OWNER_PHONE) {
      return { ...out, owner: true, via: "profile-phone" };
    }
    // حسابات التسجيل بالموبايل بتتخزن بإيميل شكله s<الرقم>@ibda2.app والبروفايل ساعات بيبقى فاضي.
    const { data: got, error } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (error) out.err = String(error.message ?? error).slice(0, 120);
    const u = got?.user as { phone?: string | null; email?: string | null } | null;
    out.authEmail = String(u?.email ?? "");
    out.authPhoneLen = String(u?.phone ?? "").replace(/\D/g, "").length;
    if (normalizePhone(u?.phone) === OWNER_PHONE) return { ...out, owner: true, via: "auth-phone" };
    const m = out.authEmail.toLowerCase().match(/^s(\d{11})@ibda2\.app$/);
    if (m && normalizePhone(m[1]) === OWNER_PHONE) return { ...out, owner: true, via: "auth-email" };
  } catch (e: any) {
    out.err = String(e?.message ?? e).slice(0, 120);
  }
  return out;
}

/** هل الحساب ده هو صاحب المنصة؟ */
export async function isOwnerUser(userId: string): Promise<boolean> {
  return (await ownerMatch(userId)).owner;
}

/** زيارات أوتوماتيكية (بوتات/معاينة لينكات/سكربتات) — مش طلبة حقيقيين، فمش بتتحسب. */
const AUTOMATED_UA = ["%curl%", "%wget%", "%python%", "%bot%", "%preview%", "%spider%", "%crawler%", "%headless%", "%compatible;%", "%macintosh%"];

export function isAutomatedUa(ua: string | null | undefined): boolean {
  const s = String(ua ?? "").trim().toLowerCase();
  if (!s) return true;
  return AUTOMATED_UA.some((p) => s.includes(p.replace(/%/g, "")));
}

/** بيشيل الزيارات الأوتوماتيكية من أي استعلام عدّ. */
function withoutAutomated(q: any) {
  let out = q;
  for (const p of AUTOMATED_UA) out = out.not("user_agent", "ilike", p);
  return out;
}

function dayStart(offsetDays = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - offsetDays);
  return d.toISOString();
}

export type OwnerDashboard = {
  generatedAt: string;
  app: {
    downloadsTotal: number;
    downloadsToday: number;
    downloads7d: number;
    installsTotal: number;
    installsToday: number;
    installs7d: number;
    installRate: number | null;
  };
  users: {
    activeNow: number;
    activeNow5: number;
    activeToday: number;
    studentsTotal: number;
    newToday: number;
    new7d: number;
  };
  library: { books: number; videos: number; courses: number; teachers: number; research: number };
  engagement: {
    booksOpenedToday: number;
    booksDownloadedToday: number;
    aiMessagesToday: number;
  };
  topOpened: { title: string; count: number }[];
  topDownloaded: { title: string; count: number }[];
  requests: { resetsPending: number; resetsToday: number; ticketsOpen: number; ticketsToday: number };
};


export async function buildOwnerDashboard(): Promise<OwnerDashboard> {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

    const today = dayStart();
    const week = dayStart(6);
    const now15 = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const now5 = new Date(Date.now() - 5 * 60 * 1000).toISOString();

    const count = async (table: string, build?: (q: any) => any) => {
      let q = db.from(table).select("*", { count: "exact", head: true });
      if (build) q = build(q);
      const { count: n } = await q;
      return n ?? 0;
    };

    const [
      downloadsTotal,
      downloadsToday,
      downloads7d,
      installsTotal,
      installsToday,
      installs7d,
      activeNow,
      activeNow5,
      studentsTotal,
      newToday,
      new7d,
      books,
      videos,
      courses,
      teachers,
      research,
      resetsPending,
      resetsToday,
      ticketsOpen,
      ticketsToday,
      booksOpenedToday,
      booksDownloadedToday,
      aiMessagesToday,
    ] = await Promise.all([
      count("app_events", (q) => withoutAutomated(q.eq("kind", "download"))),
      count("app_events", (q) => withoutAutomated(q.eq("kind", "download").gte("created_at", today))),
      count("app_events", (q) => withoutAutomated(q.eq("kind", "download").gte("created_at", week))),
      count("app_events", (q) => withoutAutomated(q.eq("kind", "install"))),
      count("app_events", (q) => withoutAutomated(q.eq("kind", "install").gte("created_at", today))),
      count("app_events", (q) => withoutAutomated(q.eq("kind", "install").gte("created_at", week))),
      count("user_presence", (q) => q.gte("last_seen", now15)),
      count("user_presence", (q) => q.gte("last_seen", now5)),
      count("profiles"),
      count("profiles", (q) => q.gte("created_at", today)),
      count("profiles", (q) => q.gte("created_at", week)),
      count("books"),
      count("videos"),
      count("courses"),
      count("youtube_links"),
      count("books", (q) => q.eq("material_type", "أبحاث")),
      count("password_reset_requests", (q) => q.in("status", ["pending", "open", "link_ready"])),
      count("password_reset_requests", (q) => q.gte("created_at", today)),
      count("support_tickets", (q) => q.eq("status", "open")),
      count("support_tickets", (q) => q.gte("created_at", today)),
      count("book_events", (q) => q.eq("event_type", "view").gte("created_at", today)),
      count("book_events", (q) => q.eq("event_type", "download").gte("created_at", today)),
      count("ai_messages", (q) => q.gte("created_at", today)),
    ]);

    // نشطين النهارده: مستخدمين مختلفين عملوا أي حدث النهارده
    const { data: activeRows } = await db
      .from("activity")
      .select("user_id")
      .gte("created_at", today)
      .limit(5000);
    const activeToday = new Set((activeRows ?? []).map((r: any) => r.user_id)).size;

    // أكتر الكتب فتحًا وتحميلًا (آخر ٣٠ يوم) — من book_events
    const month = dayStart(30);
    const { data: events } = await db
      .from("book_events")
      .select("book_id, event_type")
      .gte("created_at", month)
      .limit(20000);
    const opened = new Map<string, number>();
    const downloaded = new Map<string, number>();
    for (const e of (events ?? []) as { book_id: string; event_type: string }[]) {
      const target = e.event_type === "download" ? downloaded : e.event_type === "view" ? opened : null;
      if (!target || !e.book_id) continue;
      target.set(e.book_id, (target.get(e.book_id) ?? 0) + 1);
    }
    const top = (m: Map<string, number>) =>
      [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => ({ id, count: n }));
    const topOpenedIds = top(opened);
    const topDownloadedIds = top(downloaded);
    const ids = [...new Set([...topOpenedIds, ...topDownloadedIds].map((x) => x.id))];
    const titles = new Map<string, string>();
    if (ids.length) {
      const { data: rows } = await db.from("books").select("id, title").in("id", ids);
      for (const r of (rows ?? []) as { id: string; title: string }[]) titles.set(r.id, r.title);
    }
    const named = (list: { id: string; count: number }[]) =>
      list.map((x) => ({ title: titles.get(x.id) ?? "كتاب محذوف", count: x.count }));

    return {
      generatedAt: new Date().toISOString(),
      app: {
        downloadsTotal,
        downloadsToday,
        downloads7d,
        installsTotal,
        installsToday,
        installs7d,
        installRate: downloadsTotal > 0 ? Math.round((installsTotal / downloadsTotal) * 100) : null,
      },
      users: { activeNow, activeNow5, activeToday, studentsTotal, newToday, new7d },
      library: { books, videos, courses, teachers, research },
      engagement: { booksOpenedToday, booksDownloadedToday, aiMessagesToday },
      topOpened: named(topOpenedIds),
      topDownloaded: named(topDownloadedIds),
      requests: { resetsPending, resetsToday, ticketsOpen, ticketsToday },
    };
  }