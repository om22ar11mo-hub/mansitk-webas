import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, ChevronLeft, ExternalLink, FileText, PlayCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { MaterialLink } from "@/components/MaterialLink";
import { LazyAvatar } from "@/components/LazyAvatar";

export const Route = createFileRoute("/_authenticated/teachers/$teacherId")({
  head: () => ({
    meta: [
      { title: "صفحة المدرس | منصتك" },
      { name: "description", content: "قناة المدرس وكورسات الشرح والملفات التعليمية على منصتك." },
      { property: "og:title", content: "صفحة المدرس | منصتك" },
      { property: "og:description", content: "شاهد كورسات المدرس وحمّل ملفاته التعليمية." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TeacherDetail,
});

function TeacherDetail() {
  const { teacherId } = Route.useParams();
  const page = useQuery({
    queryKey: ["teacher", teacherId],
    queryFn: async () => {
      const [teacherResult, coursesResult, videosResult, materialsResult, courseLessons] = await Promise.all([
        supabase.from("youtube_links").select("*").eq("id", teacherId).maybeSingle(),
        supabase.from("courses").select("*").eq("teacher_id", teacherId).order("position"),
        supabase.from("videos").select("*").eq("teacher_id", teacherId).order("created_at"),
        supabase.from("materials").select("*").eq("teacher_id", teacherId).is("course_id", null).order("created_at"),
        fetchAllRows<{ video_id: string }>(() => supabase.from("course_videos").select("video_id")),
      ]);
      if (teacherResult.error || !teacherResult.data) throw notFound();
      if (coursesResult.error) throw coursesResult.error;
      if (videosResult.error) throw videosResult.error;
      if (materialsResult.error) throw materialsResult.error;
      // دروس الكورسات بتظهر جوه صفحة الكورس، مش في قائمة فيديوهات المدرس
      const lessonIds = new Set((courseLessons ?? []).map((row) => row.video_id));
      return {
        teacher: teacherResult.data,
        courses: coursesResult.data,
        videos: (videosResult.data ?? []).filter((v) => !lessonIds.has(v.id)),
        materials: materialsResult.data,
      };
    },
  });

  if (page.isLoading) return <AppShell><p className="py-16 text-center text-muted-foreground">جاري التحميل…</p></AppShell>;
  if (!page.data) return <AppShell><EmptyState text="المدرس غير موجود" /></AppShell>;
  const { teacher, courses, videos, materials } = page.data;

  return (
    <AppShell>
      <div className="mb-6 flex items-center gap-4">
        <span className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/20 text-3xl font-extrabold text-primary">
          {teacher.icon_url ? <LazyAvatar src={teacher.icon_url} alt={teacher.subject} /> : teacher.icon || teacher.name[0]}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-extrabold">{teacher.name}</h2>
          <p className="text-sm text-muted-foreground">{teacher.subject}</p>
          <Button asChild size="sm" className="mt-3">
            {teacher.url && <a href={teacher.url} target="_blank" rel="noreferrer"><ExternalLink />فتح القناة</a>}
          </Button>
        </div>
      </div>

      <SectionTitle icon="📚" title="الكورسات" />
      {courses.length === 0 ? <EmptyState text="لا توجد كورسات لهذا المدرس بعد" /> : (
        <div className="mb-7 grid gap-3 sm:grid-cols-2">
          {courses.map((course) => (
            <Link key={course.id} to="/courses/$courseId" params={{ courseId: course.id }} className="overflow-hidden rounded-2xl bg-card shadow-card">
              {course.cover_url ? <img src={course.cover_url} alt={course.title} className="aspect-video w-full object-cover" /> : <div className="flex aspect-video items-center justify-center bg-surface-2"><BookOpen className="size-10 text-primary" /></div>}
              <div className="p-3"><div className="flex items-center gap-2"><p className="flex-1 font-extrabold">{course.title}</p><span className="rounded-full bg-success/20 px-2 py-0.5 text-[11px] font-bold text-success">مجاني</span></div>{course.description && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{course.description}</p>}<span className="mt-3 block rounded-lg bg-primary py-2 text-center text-sm font-bold text-primary-foreground">ادخل للكورس 👈</span></div>
            </Link>
          ))}
        </div>
      )}

      {videos.length > 0 && <><SectionTitle icon="▶️" title="فيديوهات منفردة" /><div className="mb-7 space-y-2">{videos.map((video) => (
        <Link key={video.id} to="/videos/$videoId" params={{ videoId: video.id }} className="flex items-center gap-3 rounded-xl bg-card p-3 transition hover:bg-surface-2">
          <PlayCircle className="shrink-0 text-primary" />
          <span className="min-w-0 flex-1 text-sm font-bold leading-tight [overflow-wrap:anywhere]" dir="auto">{video.title}</span>
          <ChevronLeft className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      ))}</div></>}
      {materials.length > 0 && <><SectionTitle icon="📎" title="ملفات المدرس" /><div className="space-y-2">{materials.map((material) => <MaterialLink key={material.id} path={material.file_url} href={material.external_file_url} title={material.title} />)}</div></>}
    </AppShell>
  );
}