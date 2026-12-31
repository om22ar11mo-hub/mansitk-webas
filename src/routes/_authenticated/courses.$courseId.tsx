import { createFileRoute, notFound } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Download, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { VideoPlayer } from "@/components/VideoPlayer";
import { MaterialLink } from "@/components/MaterialLink";
import { Button } from "@/components/ui/button";
import { signedUrl } from "@/lib/media";
import { CourseQuizzes } from "@/components/CourseQuiz";

export const Route = createFileRoute("/_authenticated/courses/$courseId")({
  head: () => ({
    meta: [
      { title: "مشاهدة الكورس | منصتك" },
      { name: "description", content: "شاهد محاضرات الكورس واقرأ الملفات المرفقة داخل منصتك." },
      { property: "og:title", content: "مشاهدة الكورس | منصتك" },
      { property: "og:description", content: "محاضرات وملفات الكورس مرتبة في مكان واحد." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CourseDetail,
});

const ORDINALS = ["الأولى", "التانية", "التالتة", "الرابعة", "الخامسة", "السادسة", "السابعة", "التامنة", "التاسعة", "العاشرة"];
const lectureLabel = (i: number) => `المحاضرة ${ORDINALS[i] ?? i + 1}`;

function CourseDetail() {
  const { courseId } = Route.useParams();
  const { profile, user } = useAuth();
  const [activeId, setActiveId] = useState<string | null>(null);
  const greeted = useRef(false);
  const courseQuery = useQuery({
    queryKey: ["course", courseId],
    queryFn: async () => {
      const [courseResult, playlistResult, materialsResult, partsResult] = await Promise.all([
        supabase.from("courses").select("*, youtube_links(name, subject)").eq("id", courseId).maybeSingle(),
        supabase
          .from("course_videos")
          .select("id, position, part_id, created_at, videos(*)")
          .eq("course_id", courseId)
          .order("position")
          .order("created_at"),
        supabase.from("materials").select("*").eq("course_id", courseId).order("created_at"),
        supabase.from("course_parts").select("id, title, description, position").eq("course_id", courseId).order("position"),
      ]);
      if (courseResult.error || !courseResult.data) throw notFound();
      if (playlistResult.error) throw playlistResult.error;
      if (materialsResult.error) throw materialsResult.error;
      // كل فيديو ومعاه الجزء اللي هو فيه (لو فيه أجزاء)
      const rows = playlistResult.data.flatMap((row) =>
        row.videos ? [{ ...row.videos, partId: (row as { part_id?: string | null }).part_id ?? null }] : [],
      );
      const resolvedVideos = await Promise.all(
        rows.map(async (video) => ({ ...video, url: video.kind === "file" ? await signedUrl(video.url) : video.url })),
      );
      return {
        course: courseResult.data,
        videos: resolvedVideos,
        materials: materialsResult.data,
        parts: (partsResult.data ?? []) as { id: string; title: string; description: string | null; position: number }[],
      };
    },
  });

  const videos = courseQuery.data?.videos ?? [];
  useEffect(() => {
    if (!activeId && videos[0]) setActiveId(videos[0].id);
  }, [activeId, videos]);

  useEffect(() => {
    if (courseQuery.data && !greeted.current) {
      greeted.current = true;
      toast.success("مبروك عليك يا عم الكورس المجاني 🦾 محدش قدك، ركز بقى وفكك من السرحان 🫵🏻");
    }
  }, [courseQuery.data]);

  if (courseQuery.isLoading) return <AppShell><p className="py-16 text-center text-muted-foreground">بنجهّزلك الكورس… ثانية يا بطل ⏳</p></AppShell>;
  if (!courseQuery.data) return <AppShell><EmptyState text="الكورس ده مش موجود 😶‍🌫️" /></AppShell>;
  const { course, materials, parts } = courseQuery.data;
  const activeIndex = Math.max(0, videos.findIndex((video) => video.id === activeId));
  const activeVideo = videos[activeIndex];
  // ملفات كل محاضرة على حدة، والباقي ملفات عامة للكورس
  const videoMaterials = materials.filter((m) => activeVideo && m.video_id === activeVideo.id);
  const courseMaterials = materials.filter((m) => !m.video_id);

  return (
    <AppShell>
      <div className="mb-4">
        <p className="text-xs font-bold text-primary">{course.youtube_links?.name}</p>
        <h2 className="text-xl font-extrabold">{course.title}</h2>
        {course.description && <p className="mt-1 text-sm text-muted-foreground">{course.description}</p>}
      </div>
      {activeVideo ? (
        <>
          <VideoPlayer kind={activeVideo.kind} url={activeVideo.url} title={activeVideo.title} watermark={profile?.phone} downloadable={activeVideo.downloadable} onProgress={(w, d, done) => { if (user) void supabase.from("video_progress").upsert({ user_id: user.id, video_id: activeVideo.id, course_id: courseId, watched_seconds: w, duration_seconds: d, completed: done, updated_at: new Date().toISOString() }, { onConflict: "user_id,video_id" }); }} />
          <p className="mt-3 text-xs font-bold text-primary">{lectureLabel(activeIndex)}</p>
          <div className="flex items-center gap-2">
            <h3 className="flex-1 font-extrabold">{activeVideo.title}</h3>
            {activeVideo.downloadable && activeVideo.kind === "file" && (
              <Button asChild size="sm" variant="secondary">
                <a href={activeVideo.url} download target="_blank" rel="noreferrer"><Download />نزّله</a>
              </Button>
            )}
          </div>
          {videoMaterials.length > 0 && (
            <div className="mt-4">
              <SectionTitle icon="📎" title="ملفات المحاضرة" />
              <div className="space-y-2">
                {videoMaterials.map((material) => (
                  <MaterialLink key={material.id} path={material.file_url} href={material.external_file_url} title={material.title} />
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <EmptyState text="لسه مفيش محاضرات في الكورس ده، استنانا شوية 😅" />
      )}

      {videos.length > 0 && (
        <div className="mt-6 space-y-6">
          {parts.length > 0 ? (
            <>
              {parts.map((part, pi) => {
                const partVideos = videos.filter((v) => v.partId === part.id);
                if (!partVideos.length) return null;
                return (
                  <div key={part.id}>
                    <SectionTitle title={part.title || `الجزء ${pi + 1}`} hint={`${partVideos.length} محاضرة`} />
                    {part.description && <p className="mb-2 text-xs text-muted-foreground">{part.description}</p>}
                    <div className="space-y-2">
                      {partVideos.map((video) => (
                        <VideoRow
                          key={video.id}
                          video={video}
                          active={video.id === activeVideo?.id}
                          onPick={() => setActiveId(video.id)}
                          index={videos.findIndex((v) => v.id === video.id)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
              {videos.some((v) => !v.partId) && (
                <div>
                  <SectionTitle title="محاضرات تانية" />
                  <div className="space-y-2">
                    {videos
                      .filter((v) => !v.partId)
                      .map((video) => (
                        <VideoRow
                          key={video.id}
                          video={video}
                          active={video.id === activeVideo?.id}
                          onPick={() => setActiveId(video.id)}
                          index={videos.findIndex((v) => v.id === video.id)}
                        />
                      ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div>
              <SectionTitle icon="▶️" title="محاضرات الكورس" />
              <div className="space-y-2">
                {videos.map((video) => (
                  <VideoRow
                    key={video.id}
                    video={video}
                    active={video.id === activeVideo?.id}
                    onPick={() => setActiveId(video.id)}
                    index={videos.findIndex((v) => v.id === video.id)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {courseMaterials.length > 0 && (
        <div className="mt-7">
          <SectionTitle icon="📎" title="ملفات الكورس" />
          <div className="space-y-2">{courseMaterials.map((material) => <MaterialLink key={material.id} path={material.file_url} href={material.external_file_url} title={material.title} />)}</div>
        </div>
      )}
      <CourseQuizzes courseId={courseId} />
    </AppShell>
  );
}

/** صف محاضرة واحد جوه جزء (أو في القايمة العادية). */
function VideoRow({
  video,
  active,
  onPick,
  index,
}: {
  video: { id: string; title: string };
  active: boolean;
  onPick: () => void;
  index: number;
}) {
  return (
    <Button
      type="button"
      variant={active ? "secondary" : "ghost"}
      onClick={onPick}
      className="h-auto w-full justify-start whitespace-normal p-3 text-right"
    >
      <PlayCircle />
      <span className="flex flex-col items-start">
        <span className="text-xs text-primary">{lectureLabel(index)}</span>
        <span>{video.title}</span>
      </span>
    </Button>
  );
}
