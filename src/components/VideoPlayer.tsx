/** مشغّل فيديو محمي داخل المنصة: يوتيوب / فيسبوك / ملف مرفوع + علامة مائية برقم الطالب */
import { useEffect, useRef, useState } from "react";
import { Maximize, Minimize } from "lucide-react";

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

export function VideoPlayer({
  kind,
  url,
  title,
  watermark,
  downloadable = false,
}: {
  kind: string;
  url: string;
  title?: string;
  watermark?: string | null;
  downloadable?: boolean;
}) {
  const k = (kind as VideoKind) || guessKind(url);
  const boxRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 10, y: 15 });
  const [hidden, setHidden] = useState(false);
  const [full, setFull] = useState(false);

  // العلامة المائية بتتنقل في كل حتة
  useEffect(() => {
    const t = setInterval(() => setPos({ x: 5 + Math.random() * 60, y: 5 + Math.random() * 80 }), 3000);
    return () => clearInterval(t);
  }, []);

  // لو خرج من الصفحة أو حاول يصوّر — الشاشة تسود
  useEffect(() => {
    if (downloadable) return;
    const hide = () => setHidden(true);
    const show = () => setHidden(document.hidden);
    const key = (e: KeyboardEvent) => {
      if (e.key === "PrintScreen" || (e.metaKey && e.shiftKey)) {
        setHidden(true);
        void navigator.clipboard?.writeText("").catch(() => {});
        setTimeout(() => setHidden(false), 2500);
      }
    };
    const vis = () => setHidden(document.hidden);
    window.addEventListener("blur", hide);
    window.addEventListener("focus", show);
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("keyup", key);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("blur", hide);
      window.removeEventListener("focus", show);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("keyup", key);
      window.removeEventListener("keydown", key);
    };
  }, [downloadable]);

  useEffect(() => {
    const f = () => setFull(document.fullscreenElement === boxRef.current);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);

  function toggleFull() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void boxRef.current?.requestFullscreen?.().catch(() => {});
  }

  let media: React.ReactNode;
  const id = k === "youtube" ? youtubeId(url) : null;
  if (k === "youtube" && id) {
    media = (
      <iframe
        src={`https://www.youtube.com/embed/${id}?fs=0&modestbranding=1&rel=0`}
        title={title ?? "فيديو"}
        allow="accelerometer; autoplay; encrypted-media; gyroscope"
        loading="lazy"
        className="size-full border-0"
      />
    );
  } else if (k === "facebook") {
    media = (
      <iframe
        src={`https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false&autoplay=false`}
        title={title ?? "فيديو"}
        allow="autoplay; encrypted-media"
        loading="lazy"
        className="size-full border-0"
      />
    );
  } else {
    media = (
      <video
        src={url}
        controls
        playsInline
        preload="metadata"
        controlsList={downloadable ? "nofullscreen" : "nodownload nofullscreen noremoteplayback"}
        disablePictureInPicture
        onContextMenu={(e) => e.preventDefault()}
        className="size-full bg-black object-contain"
      >
        متصفحك لا يدعم تشغيل الفيديو.
      </video>
    );
  }

  return (
    <div
      ref={boxRef}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative w-full select-none overflow-hidden bg-black ${full ? "h-full" : "aspect-video rounded-2xl"}`}
    >
      {media}
      {watermark && (
        <span
          className="pointer-events-none absolute z-10 rounded px-2 py-0.5 text-sm font-bold text-foreground/35 transition-all duration-1000"
          style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
          dir="ltr"
        >
          {watermark}
        </span>
      )}
      {hidden && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-background p-4 text-center text-sm font-bold">
          الفيديو متوقف 🔒 ارجع للصفحة عشان تكمّل يا بطل
        </div>
      )}
      <button
        type="button"
        onClick={toggleFull}
        aria-label="ملء الشاشة"
        className="absolute bottom-2 left-2 z-30 rounded-lg bg-background/70 p-1.5 text-foreground"
      >
        {full ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
      </button>
    </div>
  );
}
