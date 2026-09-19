import { createFileRoute, notFound } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { PlayCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { VideoPlayer } from "@/components/VideoPlayer";
import { MaterialLink } from "@/components/MaterialLink";
import { Button } from "@/components/ui/button";
import { signedUrl } from "@/lib/media";

export const Route = createFileRoute("/_authenticated/courses/$courseId")({
  head: () => ({
    meta: [
      { title: "مشاهدة الكورس | منصتك" },
      { name: "description", content: "شاهد فيديوهات الكورس وحمّل الملفات المرفقة داخل منصتك." },
      { property: "og:title", content: "مشاهدة الكورس | منصتك" },
      { property: "og:description", content: "فيديوهات وملفات الكورس مرتبة في مكان واحد." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CourseDetail,
});

function CourseDetail() {
  const { courseId } = Route.useParams();
  const [activeId, setActiveId] = useState<string | null>(null);
  const courseQuery = useQuery({
    queryKey: ["course", courseId],
    queryFn: async () => {
      const [courseResult, playlistResult, materialsResult] = await Promise.all([
        supabase.from("courses").select("*, youtube_links(name, subject)").eq("id", courseId).maybeSingle(),
        supabase.from("course_videos").select("id, position, videos(*)").eq("course_id", courseId).order("position"),
        supabase.from("materials").select("*").eq("course_id", courseId).order("created_at"),
      ]);
      if (courseResult.error || !courseResult.data) throw notFound();
      if (playlistResult.error) throw playlistResult.error;
      if (materialsResult.error) throw materialsResult.error;
      const videos = playlistResult.data.flatMap((row) => row.videos ? [row.videos] : []);
      const resolvedVideos = await Promise.all(videos.map(async (video) => ({ ...video, url: video.kind === "file" ? await signedUrl(video.url) : video.url })));
      return { course: courseResult.data, videos: resolvedVideos, materials: materialsResult.data };
    },
  });

  const videos = courseQuery.data?.videos ?? [];
  useEffect(() => {
    if (!activeId && videos[0]) setActiveId(videos[0].id);
  }, [activeId, videos]);

  if (courseQuery.isLoading) return <AppShell><p className="py-16 text-center text-muted-foreground">جاري تجهيز الكورس…</p></AppShell>;
  if (!courseQuery.data) return <AppShell><EmptyState text="الكورس غير موجود" /></AppShell>;
  const { course, materials } = courseQuery.data;
  const activeVideo = videos.find((video) => video.id === activeId) ?? videos[0];

  return (
    <AppShell>
      <div className="mb-4">
        <p className="text-xs font-bold text-primary">{course.youtube_links?.name}</p>
        <h2 className="text-xl font-extrabold">{course.title}</h2>
        {course.description && <p className="mt-1 text-sm text-muted-foreground">{course.description}</p>}
      </div>
      {activeVideo ? <><VideoPlayer kind={activeVideo.kind} url={activeVideo.url} title={activeVideo.title} /><h3 className="mt-3 font-extrabold">{activeVideo.title}</h3></> : <EmptyState text="لا توجد فيديوهات في هذا الكورس بعد" />}

      {videos.length > 0 && <div className="mt-6"><SectionTitle icon="▶️" title="فيديوهات الكورس" /><div className="space-y-2">{videos.map((video, index) => <Button key={video.id} type="button" variant={video.id === activeVideo?.id ? "secondary" : "ghost"} onClick={() => setActiveId(video.id)} className="h-auto w-full justify-start whitespace-normal p-3 text-right"><PlayCircle /><span>{index + 1}. {video.title}</span></Button>)}</div></div>}
      {materials.length > 0 && <div className="mt-7"><SectionTitle icon="📎" title="ملفات الكورس" /><div className="space-y-2">{materials.map((material) => <MaterialLink key={material.id} path={material.file_url} title={material.title} />)}</div></div>}
    </AppShell>
  );
}