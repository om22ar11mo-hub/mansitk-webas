// صفحات المدرسين العامة: قراءة بصلاحية السيرفر، وبترجّع بيانات عامة بس
// (اسم المدرس، مادته، صورته، قناته، وفيديوهاته) — مفيش أي بيانات طلاب.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type PublicTeacher = {
  id: string;
  slug: string;
  name: string;
  subject: string;
  icon: string | null;
  iconUrl: string | null;
  channelUrl: string | null;
  videoCount: number;
  grades: string[];
};

export type PublicTeacherVideo = {
  id: string;
  title: string;
  grade: string | null;
  kind: string | null;
  createdAt: string | null;
};

// الرابط اللاتيني: بننقل الاسم العربي لحروف لاتينية + ٨ حروف من الـid، عشان
// اللينك يبقى آمن في كل المتصفحات والواتساب وجوجل (العربي في المسار بيتلخبط).
const AR_TO_LATIN: Record<string, string> = {
  ا: "a", أ: "a", إ: "a", آ: "a", ى: "a", ة: "a", ء: "",
  ب: "b", ت: "t", ث: "th", ج: "j", ح: "h", خ: "kh", د: "d", ذ: "dh",
  ر: "r", ز: "z", س: "s", ش: "sh", ص: "s", ض: "d", ط: "t", ظ: "z",
  ع: "a", غ: "gh", ف: "f", ق: "q", ك: "k", ل: "l", م: "m", ن: "n",
  ه: "h", و: "w", ي: "y", ؤ: "w", ئ: "y", لا: "la",
};

export function teacherSlug(name: string, id: string): string {
  const latin = (name || "teacher")
    .trim()
    .split("")
    .map((ch) => (AR_TO_LATIN[ch] !== undefined ? AR_TO_LATIN[ch] : ch))
    .join("")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50) || "teacher";
  return `${latin}-${id.slice(0, 8)}`;
}

let cache: { at: number; rows: PublicTeacher[] } | null = null;
const CACHE_MS = 60_000;

export const listPublicTeachers = createServerFn({ method: "GET" }).handler(async () => {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.rows;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const [{ data: teachers, error }, { data: videos }, { data: subjects }] = await Promise.all([
    supabaseAdmin
      .from("youtube_links")
      .select("id, name, subject, icon, icon_url, url, created_at")
      .order("created_at", { ascending: false })
      .limit(500),
    supabaseAdmin.from("videos").select("teacher_id, grade, subject_id").limit(5000),
    supabaseAdmin.from("subjects").select("id, name").limit(500),
  ]);
  if (error) throw new Error(error.message);

  const subjectName = new Map<string, string>();
  for (const s of subjects ?? []) subjectName.set(String((s as any).id), String((s as any).name ?? ""));

  const counts = new Map<string, { n: number; grades: Set<string>; subjects: Map<string, number> }>();
  for (const v of videos ?? []) {
    const key = String((v as any).teacher_id ?? "");
    if (!key) continue;
    const cur = counts.get(key) ?? { n: 0, grades: new Set<string>(), subjects: new Map<string, number>() };
    cur.n += 1;
    const g = (v as any).grade;
    if (g) cur.grades.add(String(g));
    const sid = String((v as any).subject_id ?? "");
    if (sid && subjectName.get(sid)) {
      const nm = subjectName.get(sid)!;
      cur.subjects.set(nm, (cur.subjects.get(nm) ?? 0) + 1);
    }
    counts.set(key, cur);
  }

  const rows: PublicTeacher[] = (teachers ?? []).map((t: any) => {
    // المادة من فيديوهات المدرس فعلًا، والحقل المكتوب بيبقى احتياطي بس
    const stat = counts.get(t.id);
    const dominant = stat
      ? [...stat.subjects.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
      : null;
    return {
    id: t.id,
    slug: teacherSlug(t.name, t.id),
    name: t.name,
    subject: dominant || t.subject || "",
    icon: t.icon ?? null,
    iconUrl: t.icon_url ?? null,
    channelUrl: t.url ?? null,
    videoCount: stat?.n ?? 0,
    grades: [...(stat?.grades ?? [])],
    };
  });
  cache = { at: Date.now(), rows };
  return rows;
});

export const getPublicTeacher = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const wanted = decodeURIComponent(data.slug).trim();
    const teachers = await listPublicTeachers();
    const found =
      teachers.find((t) => t.slug === wanted) ??
      teachers.find((t) => t.slug.endsWith(`-${wanted.slice(-8)}`));
    if (!found) return null;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: videos }, { data: materials }] = await Promise.all([
      supabaseAdmin
        .from("videos")
        .select("id, title, grade, kind, created_at")
        .eq("teacher_id", found.id)
        .order("created_at", { ascending: false })
        .limit(40),
      supabaseAdmin.from("materials").select("id").eq("teacher_id", found.id).limit(200),
    ]);

    return {
      teacher: {
        id: found.id,
        slug: found.slug,
        name: found.name,
        subject: found.subject,
        icon: found.icon,
        channelUrl: found.channelUrl,
      },
      videos: (videos ?? []).map((v: any) => ({
        id: v.id,
        title: v.title,
        grade: v.grade ?? null,
        kind: v.kind ?? null,
        createdAt: v.created_at ?? null,
      })) as PublicTeacherVideo[],
      materialCount: (materials ?? []).length,
    };
  });
