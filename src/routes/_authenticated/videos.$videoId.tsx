// صفحة المراجعة الواحدة: المشغّل + ملفاتها المرفقة + بيانات التصنيف.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { VideoPlayer } from "@/components/VideoPlayer";
import { MaterialLink } from "@/components/MaterialLink";
import { signedUrl } from "@/lib/media";

export const Route = createFileRoute("/_authenticated/videos/$videoId")({
  head: () => ({
    meta: [
      { title: "مراجعة | منصتك" },
      { name: "description", content: "شاهد المراجعة وملفاتها المرفقة داخل منصتك." },
      { property: "og:type", content: "video.other" },
      { property: "og:title", content: "مراجعة على منصتك" },
      { property: "og:description", content: "مراجعة مصنّفة بالصف والمادة والمدرس — شاهدها على منصتك." },
      { property: "og:image", content: "https://www.mansitk.workers.dev/og-image.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://www.mansitk.workers.dev/og-image.png" },
    ],
  }),
  component: VideoPage,
});

function VideoPage() {
  const { videoId } = Route.useParams();
  const { profile, user } = useAuth();
  const [playUrl, setPlayUrl] = useState("");

  const page = useQuery({
    queryKey: ["video", videoId],
    queryFn: async () => {
      const [videoResult, materialsResult] = await Promise.all([
        supabase
          .from("videos")
          .select("*, youtube_links(name, subject), subjects(name)")
          .eq("id", videoId)
          .maybeSingle(),
        supabase.from("materials").select("*").eq("video_id", videoId).order("created_at"),
      ]);
      if (videoResult.error) throw videoResult.error;
      if (materialsResult.error) throw materialsResult.error;
      return { video: videoResult.data as any, materials: materialsResult.data ?? [] };
    },
  });

  useEffect(() => {
    const v = page.data?.video;
    if (!v) return;
    if (v.kind === "file") {
      void signedUrl(v.url).then(setPlayUrl).catch(() => setPlayUrl(""));
    } else {
      setPlayUrl(v.url);
    }
  }, [page.data?.video]);

  if (page.isLoading) return <AppShell><p className="py-16 text-center text-muted-foreground">بنجهّزلك المراجعة… ⏳</p></AppShell>;
  if (!page.data?.video) return <AppShell><EmptyState text="المراجعة دي مش موجودة" /></AppShell>;

  const { video, materials } = page.data as { video: any; materials: any[] };
  const meta = [
    video.subjects?.name || video.youtube_links?.subject,
    video.grade,
    video.system,
    video.section,
    video.term,
    video.year,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <AppShell>
      <div className="mb-3">
        {video.youtube_links?.name && (
          <p className="text-xs font-bold text-primary">{video.youtube_links.name}</p>
        )}
        <h2 className="text-xl font-extrabold">{video.title}</h2>
        {meta && <p className="mt-1 text-xs text-muted-foreground">{meta}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {video.review_type && (
            <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">
              {video.review_type}
            </span>
          )}
          {video.note && <span className="text-[11px] font-bold text-warning">⚠️ {video.note}</span>}
        </div>
      </div>

      {playUrl ? (
        <VideoPlayer
          kind={video.kind}
          url={playUrl}
          title={video.title}
          watermark={profile?.phone}
          downloadable={video.downloadable}
          onProgress={(w, d, done) => {
            if (user)
              void supabase.from("video_progress").upsert(
                {
                  user_id: user.id,
                  video_id: video.id,
                  course_id: null,
                  watched_seconds: w,
                  duration_seconds: d,
                  completed: done,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: "user_id,video_id" },
              );
          }}
        />
      ) : (
        <p className="rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground">جاري تحميل الفيديو…</p>
      )}

      {materials.length > 0 && (
        <div className="mt-6">
          <SectionTitle icon="📎" title="ملفات المراجعة" />
          <div className="space-y-2">
            {materials.map((m) => (
              <MaterialLink key={m.id} path={m.file_url} href={m.external_file_url} title={m.title} />
            ))}
          </div>
        </div>
      )}

      <Link to="/reviews" className="mt-6 inline-block text-sm font-bold text-primary">
        ← كل المراجعات
      </Link>
    </AppShell>
  );
}
