import { useEffect, useRef, useState } from "react";

/**
 * Teacher avatars are full-size uploads (60–130KB each) shown in a 56px circle.
 * Supabase image transformations are not enabled on this project, so instead of
 * shrinking the file we keep the request off the wire until the card is actually
 * near the viewport — the browser's own lazy loading still fetches images that sit
 * ~1250px below the fold.
 */
export function LazyAvatar({
  src,
  alt,
  className = "size-full object-cover",
}: {
  src: string;
  alt?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [show, setShow] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || show) return;
    if (typeof IntersectionObserver === "undefined") {
      setShow(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShow(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [show]);

  return (
    <span ref={ref} className="block size-full">
      {show && !failed ? <img onError={() => setFailed(true)} src={src} alt={alt ?? ""} loading="lazy" decoding="async" className={className} /> : null}
    </span>
  );
}
