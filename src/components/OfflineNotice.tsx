import { useEffect, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSavedBooks } from "@/hooks/use-saved-books";
import { readLastBook } from "@/lib/session-cache";

const SESSION_KEY = "mansitk_offline_notice_v1";

/**
 * رسالة وسط الشاشة أول ما المستخدم يبقى أوفلاين: بتوريه فين الكتب المحفوظة.
 * بتظهر مرة واحدة في كل جلسة أوفلاين، ومش بتظهر جوه صفحة «اللي حمّلته».
 */
export function OfflineNotice() {
  const [online, setOnline] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const lastBook = readLastBook();
  const { rows, loading } = useSavedBooks();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    const sync = () => {
      const isOnline = navigator.onLine;
      setOnline(isOnline);
      if (isOnline) {
        // أول ما النت يرجع بنصفّر العلامة، فالرسالة تظهر تاني في المرة الجاية
        try {
          sessionStorage.removeItem(SESSION_KEY);
        } catch {
          /* ignore */
        }
      }
    };
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  const hasSaved = rows.length > 0;
  // مش بنعرضها في صفحات «اللي حمّلته» ولا القارئ — الطالب أصلاً جوه الكتب المحفوظة
  const onSavedPage = pathname.startsWith("/offline") || pathname.startsWith("/read/");

  if (online || dismissed || loading || onSavedPage) return null;

  const alreadyShown = (() => {
    try {
      return sessionStorage.getItem(SESSION_KEY) === "1";
    } catch {
      return false;
    }
  })();
  if (alreadyShown) return null;

  function close() {
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      /* ignore */
    }
    setDismissed(true);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-5">
      <div className="relative w-full max-w-sm rounded-2xl bg-card p-5 text-center shadow-card">
        <button
          type="button"
          aria-label="قفل"
          onClick={close}
          className="absolute left-3 top-3 rounded-full bg-surface p-1.5 text-muted-foreground"
        >
          <X className="size-4" />
        </button>
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary">
          <WifiOff className="size-7" />
        </span>
        <p className="mt-3 text-lg font-extrabold">إنت دلوقتي مش على النت 📴</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {hasSaved
            ? "تقدر تفتح الكتب اللي حمّلتها من صفحة «اللي حمّلته»."
            : "مفيش كتب محفوظة — وصّل النت وحمّل اللي إنت عايزه."}
        </p>
        {lastBook?.id && (
          <button
            type="button"
            className="mt-4 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground"
            onClick={() => {
              close();
              window.location.assign(`/read/${lastBook.id}`);
            }}
          >
            افتح آخر كتاب{lastBook.title ? `: ${String(lastBook.title).slice(0, 24)}` : ""}
          </button>
        )}
        {hasSaved && (
          <button
            type="button"
            className={`${lastBook?.id ? "mt-2" : "mt-4"} flex min-h-[48px] w-full items-center justify-center rounded-xl ${lastBook?.id ? "border border-border bg-secondary text-secondary-foreground" : "bg-primary text-primary-foreground"} text-sm font-bold`}
            onClick={() => {
              close();
              // تنقّل كامل (مش راوتر) عشان الـservice worker يخدم صفحة
              // «اللي حمّلته» من الكاش وإحنا أوفلاين.
              window.location.assign("/offline");
            }}
          >
            يلا نروح
          </button>
        )}
        <Button variant="secondary" className="mt-2 w-full" onClick={close}>
          تمام
        </Button>
      </div>
    </div>
  );
}
