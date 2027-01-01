import { useEffect, useState } from "react";
import { Download, HardDriveDownload, X } from "lucide-react";
import { myDownloadedBooks } from "@/lib/book-events.functions";
import { getPlatformFileUrl } from "@/lib/api/storage.functions";
import { useAuth } from "@/hooks/use-auth";
import { listSavedBooks, saveBook } from "@/lib/offline-books";

const KEY = "mansitk_saved_elsewhere_v1";

type Row = { id: string; title: string; subject?: string | null; file_url: string; pages?: number | null };

/**
 * لما الطالب يفتح حسابه من جهاز جديد: الكتب المحمّلة على جهاز تاني مش بتنزل
 * لوحدها (التخزين على الجهاز نفسه). فبنوريه الكتب دي بالاسم، وكل كتاب جنبه
 * «تنزيل» أو «تجاهل» — بدل ما نوديه المكتبة كلها.
 * بتظهر مرة واحدة في الجلسة، ومش بتظهر لو الجهاز ده فيه كتب أصلًا.
 */
export function SavedElsewhereNotice() {
  const { user } = useAuth();
  const [books, setBooks] = useState<Row[]>([]);
  const [show, setShow] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);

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
      const res = await myDownloadedBooks();
      if (!alive || !res.ok) return;
      const onDevice = new Set(local.map((b) => b.bookId));
      const rows = (res.books as Row[]).filter((b) => !onDevice.has(b.id));
      if (rows.length === 0) return;
      setBooks(rows.slice(0, 12));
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

  function ignore(id: string) {
    setBooks((b) => {
      const next = b.filter((x) => x.id !== id);
      if (next.length === 0) dismiss();
      return next;
    });
  }

  async function download(row: Row) {
    setBusyId(row.id);
    try {
      const { url } = await getPlatformFileUrl({ data: { key: row.file_url, expiresInSeconds: 3600 } });
      if (!url) throw new Error("no url");
      await saveBook(row.id, row.title, url);
      setSavedIds((s) => [...s, row.id]);
      ignore(row.id);
    } catch {
      /* سيبه في القائمة عشان يجرب تاني */
    }
    setBusyId(null);
  }

  // بانر ثابت مش في مسار المحتوى: كان بيوصل بعد الهيدريشن ويزق قايمة المكتبة
  // لتحت (قفزة 0.46)، دلوقتي بيطلع فوق الشريط السفلي من غير ما يحرّك حاجة.
  return (
    <div className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-h-[42vh] w-auto max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-4 shadow-card">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          <HardDriveDownload className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold">عندك {books.length} كتاب محفوظ على جهاز تاني</p>
          <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
            نزّل اللي تحبه، والباقي تجاهل.
          </p>
        </div>
        <button type="button" onClick={dismiss} aria-label="إغلاق" className="p-1 text-muted-foreground">
          <X className="size-4" />
        </button>
      </div>

      <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto">
        {books.map((b) => (
          <li key={b.id} className="flex items-center gap-2 rounded-xl bg-surface px-2.5 py-2">
            <span className="min-w-0 flex-1">
              <span className="line-clamp-1 block text-[12.5px] font-bold">{b.title}</span>
              <span className="block text-[10.5px] text-muted-foreground">{b.subject ?? "—"}</span>
            </span>
            <button
              type="button"
              disabled={busyId === b.id}
              onClick={() => void download(b)}
              className="shrink-0 rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-bold text-primary-foreground disabled:opacity-60"
            >
              {busyId === b.id ? "بينزل…" : savedIds.includes(b.id) ? "اتنزل ✓" : "تنزيل"}
            </button>
            <button
              type="button"
              onClick={() => ignore(b.id)}
              className="shrink-0 rounded-lg px-2 py-1.5 text-[11px] font-bold text-muted-foreground"
            >
              تجاهل
            </button>
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={dismiss}
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-surface px-3 py-2 text-xs font-bold text-muted-foreground"
      >
        <Download className="size-3.5" /> بعدين
      </button>
    </div>
  );
}
