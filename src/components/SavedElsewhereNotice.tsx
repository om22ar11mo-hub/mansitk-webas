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
  const [open, setOpen] = useState(false);
  const [downloadingAll, setDownloadingAll] = useState(false);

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

  async function downloadAll() {
    setDownloadingAll(true);
    try {
      for (const row of [...books]) {
        try {
          await download(row);
        } catch {
          /* كمّل الباقي */
        }
      }
    } finally {
      setDownloadingAll(false);
    }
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

  // شريط رفيع ثابت فوق شريط التنقل — مش في مسار المحتوى (كان بيزق المكتبة
  // لتحت = قفزة 0.46)، ومش بانل كبير بيغطي القايمة. القايمة بتتفتح منه لو حب.
  return (
    <div
      dir="rtl"
      className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-2xl shadow-card"
    >
      <div
        className="overflow-hidden rounded-2xl border"
        style={{ backgroundColor: "#fbf4e8", borderColor: "#e3d8c3" }}
      >
      <div className="flex items-center gap-2 px-2.5 py-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          <HardDriveDownload className="size-4" />
        </span>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="min-w-0 flex-1 text-right"
          aria-expanded={open}
        >
          <span className="block truncate text-[12.5px] font-extrabold text-[#2a2018]">
            عندك {books.length.toLocaleString("ar-EG")} كتاب على جهاز تاني
          </span>
          <span className="block text-[10.5px] font-semibold text-[#5b4a3a]">
            {open ? "اقفل القايمة" : "شوف القايمة"}
          </span>
        </button>
        <button
          type="button"
          disabled={downloadingAll || books.length === 0}
          onClick={() => void downloadAll()}
          className="shrink-0 rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-bold text-primary-foreground disabled:opacity-60"
        >
          {downloadingAll ? "بينزل…" : "تنزيل الكل"}
        </button>
        <button
          type="button"
          onClick={dismiss}
          aria-label="إغلاق"
          className="shrink-0 p-1 text-[#8b7a68]"
        >
          <X className="size-4" />
        </button>
      </div>

      {open && (
        <ul className="max-h-[32vh] space-y-1.5 overflow-y-auto border-t border-[#e3d8c3] p-2">
          {books.map((b) => (
            <li key={b.id} className="flex items-center gap-2 rounded-xl bg-[#fffdf8] px-2.5 py-2">
              <span className="min-w-0 flex-1">
                <span className="line-clamp-1 block text-[12.5px] font-bold text-[#2a2018]">
                  {b.title}
                </span>
                <span className="block text-[10.5px] text-[#8b7a68]">{b.subject ?? "—"}</span>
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
                className="shrink-0 rounded-lg px-2 py-1.5 text-[11px] font-bold text-[#8b7a68]"
              >
                تجاهل
              </button>
            </li>
          ))}
        </ul>
      )}
      </div>
    </div>
  );
}
