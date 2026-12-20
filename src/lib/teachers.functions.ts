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

/** الاسم العربي بيفضل عربي في الرابط، ومعاه ٨ حروف من الـid عشان يبقى فريد */
export function teacherSlug(name: string, id: string): string {
  const clean = (name || "مدرس")
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${clean}-${id.slice(0, 8)}`;
}

let cache: { at: number; rows: PublicTeacher[] } | null = null;
const CACHE_MS = 60_000;

export const listPublicTeachers = createServerFn({ method: "GET" }).handler(async () => {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.rows;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const [{ data: teachers, error }, { data: videos }] = await Promise.all([
    supabaseAdmin
      .from("youtube_links")
      .select("id, name, subject, icon, icon_url, url, created_at")
      .order("created_at", { ascending: false })
      .limit(500),
    supabaseAdmin.from("videos").select("teacher_id, grade").limit(5000),
  ]);
  if (error) throw new Error(error.message);

  const counts = new Map<string, { n: number; grades: Set<string> }>();
  for (const v of videos ?? []) {
    const key = String((v as any).teacher_id ?? "");
    if (!key) continue;
    const cur = counts.get(key) ?? { n: 0, grades: new Set<string>() };
    cur.n += 1;
    const g = (v as any).grade;
    if (g) cur.grades.add(String(g));
    counts.set(key, cur);
  }

  const rows: PublicTeacher[] = (teachers ?? []).map((t: any) => ({
    id: t.id,
    slug: teacherSlug(t.name, t.id),
    name: t.name,
    subject: t.subject ?? "",
    icon: t.icon ?? null,
    iconUrl: t.icon_url ?? null,
    channelUrl: t.url ?? null,
    videoCount: counts.get(t.id)?.n ?? 0,
    grades: [...(counts.get(t.id)?.grades ?? [])],
  }));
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
