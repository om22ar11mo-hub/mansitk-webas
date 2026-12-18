import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, HardDrive, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  deleteSavedBook,
  formatBytes,
  getSavedObjectUrl,
  listSavedBooks,
  type SavedBook,
} from "@/lib/offline-books";

function formatDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString("ar-EG", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

/** قسم «اللي نزّلته» في «حسابي» — نفس الملفات المحفوظة على الجهاز. */
export function SavedDownloads() {
  const [rows, setRows] = useState<SavedBook[]>([]);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    const list = await listSavedBooks();
    setRows(list);
    setLoading(false);
  }

  useEffect(() => {
    void refresh();
  }, []);

  const total = rows.reduce((s, r) => s + r.size, 0);

  async function open(bookId: string) {
    const url = await getSavedObjectUrl(bookId);
    if (!url) {
      toast.error("الملف مش موجود على الجهاز — نزّله تاني من المكتبة");
      void refresh();
      return;
    }
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
  }

  async function remove(book: SavedBook) {
    if (!confirm(`مسح «${book.title}» من جهازك؟`)) return;
    await deleteSavedBook(book.bookId);
    toast.success("اتمسح من الجهاز");
    void refresh();
  }

  return (
    <div className="mt-4 rounded-2xl bg-card p-4 shadow-card">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-extrabold">
          <HardDrive className="size-4 text-primary" /> اللي نزّلته
        </p>
        {rows.length > 0 && (
          <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] text-muted-foreground">
            {rows.length} ملف · {formatBytes(total)}
          </span>
        )}
      </div>
      <p className="mb-3 text-[11px] leading-5 text-muted-foreground">
        الملفات دي محفوظة على جهازك وبتفتح من غير إنترنت.
      </p>

      {loading ? (
        <p className="py-4 text-center text-xs text-muted-foreground">بنحسب اللي عندك…</p>
      ) : rows.length === 0 ? (
        <div className="rounded-xl bg-surface p-4 text-center">
          <p className="text-sm font-bold">لسه ما نزّلتش حاجة</p>
          <p className="mt-1 text-[11px] text-muted-foreground">ابدأ من المكتبة.</p>
          <Button asChild size="sm" variant="secondary" className="mt-3">
            <Link to="/library">روح للمكتبة</Link>
          </Button>
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.bookId} className="rounded-xl bg-surface p-3">
              <div className="flex items-start gap-2">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                  <BookOpen className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{row.title}</p>
                  <p className="text-[11px] text-muted-foreground">
                    PDF · {formatBytes(row.size)} · {formatDate(row.savedAt)}
                  </p>
                </div>
              </div>
              <div className="mt-2 flex gap-2">
                <Button size="sm" className="flex-1" onClick={() => void open(row.bookId)}>
                  افتح
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="flex-1"
                  onClick={() => void remove(row)}
                >
                  <Trash2 className="ml-1 size-4" /> امسح
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
