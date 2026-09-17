/** مشغّل فيديو داخل المنصة: يوتيوب / فيسبوك / ملف مرفوع */

export type VideoKind = "youtube" | "facebook" | "file";

export function youtubeId(url: string) {
  const m =
    url.match(/(?:youtu\.be\/|v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{6,})/) ?? null;
  return m?.[1] ?? null;
}

export function guessKind(url: string): VideoKind {
  if (/youtu\.?be/.test(url)) return "youtube";
  if (/facebook\.com|fb\.watch/.test(url)) return "facebook";
  return "file";
}

export function VideoPlayer({ kind, url, title }: { kind: string; url: string; title?: string }) {
  const k = (kind as VideoKind) || guessKind(url);

  if (k === "youtube") {
    const id = youtubeId(url);
    if (id) {
      return (
        <div className="aspect-video w-full overflow-hidden rounded-2xl bg-black">
          <iframe
            src={`https://www.youtube.com/embed/${id}`}
            title={title ?? "فيديو"}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            loading="lazy"
            className="size-full border-0"
          />
        </div>
      );
    }
  }

  if (k === "facebook") {
    return (
      <div className="aspect-video w-full overflow-hidden rounded-2xl bg-black">
        <iframe
          src={`https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false&autoplay=false`}
          title={title ?? "فيديو"}
          allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share; fullscreen"
          allowFullScreen
          loading="lazy"
          className="size-full border-0"
        />
      </div>
    );
  }

  return (
    <video src={url} controls playsInline preload="metadata" className="w-full rounded-2xl bg-black">
      متصفحك لا يدعم تشغيل الفيديو.
    </video>
  );
}
