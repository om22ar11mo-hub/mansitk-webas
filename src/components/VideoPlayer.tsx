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
  onProgress,
}: {
  onProgress?: (watched: number, duration: number, completed: boolean) => void;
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
  const lastSent = useRef(0);

  // العلامة المائية بتتنقل في كل حتة
  useEffect(() => {
    const t = setInterval(() => setPos({ x: 5 + Math.random() * 60, y: 5 + Math.random() * 80 }), 3000);
    return () => clearInterval(t);
  }, []);

  // الحماية: الشاشة تسود بس في ٣ حالات — الطالب ساب التاب، أو حاول يعمل سكرين شوت،
  // أو بدأ تسجيل شاشة. أي لمس/ضغط عادي جوه الصفحة (حتى جوه مشغل يوتيوب) مبيوقفش الفيديو.
  useEffect(() => {
    if (downloadable) return;
    let blurTimer: number | undefined;
    let restoreTimer: number | undefined;

    const hide = (restoreAfterMs = 0) => {
      window.clearTimeout(restoreTimer);
      setHidden(true);
      if (restoreAfterMs) restoreTimer = window.setTimeout(() => setHidden(false), restoreAfterMs);
    };
    const show = () => {
      window.clearTimeout(restoreTimer);
      setHidden(false);
    };

    // سكرين شوت: PrintScreen أو Cmd+Shift+S / Ctrl+Shift+S
    const key = (e: KeyboardEvent) => {
      const combo = e.shiftKey && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s";
      if (e.key === "PrintScreen" || combo) {
        hide(2500);
        void navigator.clipboard?.writeText("").catch(() => {});
      }
    };

    // ساب التاب أو رجع لها
    const vis = () => {
      if (document.hidden) hide();
      else show();
    };

    // فقدان التركيز: بنتجاهله لو التركيز راح لمشغل جوه الصفحة نفسها (يوتيوب/فيسبوك)
    const onBlur = () => {
      window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        const active = document.activeElement as HTMLElement | null;
        const insidePlayer = !!active && !!boxRef.current && boxRef.current.contains(active);
        if (document.hidden || insidePlayer) return;
        if (!document.hasFocus()) hide();
      }, 400);
    };
    const onFocus = () => {
      window.clearTimeout(blurTimer);
      if (!document.hidden) show();
    };

    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("keyup", key);
    window.addEventListener("keydown", key);

    // تسجيل الشاشة: أي محاولة getDisplayMedia بتوقف العرض
    const md = navigator.mediaDevices;
    const original = md?.getDisplayMedia?.bind(md);
    if (md && original) {
      md.getDisplayMedia = ((...args: Parameters<MediaDevices["getDisplayMedia"]>) => {
        hide(4000);
        return original(...args);
      }) as MediaDevices["getDisplayMedia"];
    }

    return () => {
      window.clearTimeout(blurTimer);
      window.clearTimeout(restoreTimer);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("keyup", key);
      window.removeEventListener("keydown", key);
      if (md && original) md.getDisplayMedia = original as MediaDevices["getDisplayMedia"];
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
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          const now = Date.now();
          if (!onProgress || now - lastSent.current < 5000) return;
          lastSent.current = now;
          onProgress(Math.floor(v.currentTime), Math.floor(v.duration || 0), v.duration > 0 && v.currentTime / v.duration > 0.9);
        }}
        onEnded={(e) => onProgress?.(Math.floor(e.currentTarget.duration || 0), Math.floor(e.currentTarget.duration || 0), true)}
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
      {watermark && k !== "youtube" && (
        <span
          className="pointer-events-none absolute z-10 rounded px-2 py-0.5 text-sm font-extrabold text-sky-300/70 [text-shadow:0_0_4px_rgba(220,38,38,0.6)] transition-all duration-1000"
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
