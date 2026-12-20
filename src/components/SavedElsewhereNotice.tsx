import { useEffect, useState } from "react";
import { HardDriveDownload } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { myDownloadedBookCount } from "@/lib/book-events.functions";
import { useAuth } from "@/hooks/use-auth";
import { listSavedBooks } from "@/lib/offline-books";

const KEY = "mansitk_saved_elsewhere_v1";

/**
 * لما الطالب يفتح حسابه من جهاز جديد: الكتب المحمّلة على جهاز تاني مش بتنزل
 * لوحدها (التخزين على الجهاز نفسه). فبنقول له إن عنده كتب محمّلة، ويدوس ينزّلها.
 * بتظهر مرة واحدة في الجلسة، ومش بتظهر لو الجهاز ده فيه كتب أصلًا.
 */
export function SavedElsewhereNotice() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [count, setCount] = useState(0);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    void (async () => {
      try {
        if (sessionStorage.getItem(KEY) === "1") return;
      } catch {
        /* ignore */
      }
      const local = await listSavedBooks();
      if (!alive || local.length > 0) return;
      // هل الطالب ده حمّل كتب على جهاز تاني؟ (بنسأل السيرفر — RLS بيمنع القراءة المباشرة)
      const res = await myDownloadedBookCount();
      if (!alive || !res.ok || res.count === 0) return;
      setCount(res.count);
      setShow(true);
    })();
    return () => {
      alive = false;
    };
  }, [user?.id]);

  if (!show) return null;

  function dismiss() {
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
    setShow(false);
  }

  return (
    <div className="fixed inset-x-3 bottom-24 z-[55] mx-auto max-w-md rounded-2xl bg-card p-4 shadow-card">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          <HardDriveDownload className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-extrabold">عندك {count} كتاب محفوظ على جهاز تاني</p>
          <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
            الكتب المحمّلة بتتخزّن على الجهاز اللي حمّلتها منه. نزّلها هنا عشان تفتح من غير نت
            على الجهاز ده كمان.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => {
                dismiss();
                void navigate({ to: "/library" });
              }}
              className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground"
            >
              نزّلها هنا
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="rounded-xl bg-surface px-3 py-2 text-xs font-bold text-muted-foreground"
            >
              بعدين
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
