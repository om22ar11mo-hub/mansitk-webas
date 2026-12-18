import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, BookOpen, HardDrive, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import {
  deleteSavedBook,
  formatBytes,
  getSavedObjectUrl,
  listSavedBooks,
  type SavedBook,
} from "@/lib/offline-books";

export const Route = createFileRoute("/_authenticated/offline")({
  head: () => ({
    meta: [
      { title: "اللي حمّلته | منصتك" },
      { name: "description", content: "الكتب المحفوظة على جهازك — تفتح من غير إنترنت." },
    ],
  }),
  component: OfflinePage,
});

function OfflinePage() {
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
    // البلوب بيفضل محتاج تفريغ بعد فترة
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
  }

  async function remove(book: SavedBook) {
    if (!confirm(`مسح «${book.title}» من جهازك؟`)) return;
    await deleteSavedBook(book.bookId);
    toast.success("اتمسح من الجهاز");
    void refresh();
  }

  return (
    <AppShell>
      <div className="mb-2 flex items-center justify-between gap-2">
        <SectionTitle icon="💾" title="اللي حمّلته" />
        <Button asChild variant="ghost" size="sm">
          <Link to="/library">
            <ArrowRight className="size-4" /> المكتبة
          </Link>
        </Button>
      </div>

      <p className="mb-3 text-xs text-muted-foreground">
        الكتب دي محفوظة على جهازك وبتفتح من غير إنترنت.
        {rows.length > 0 && ` (${rows.length} ملف · ${formatBytes(total)})`}
      </p>

      {loading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">بنحسب اللي عندك…</p>
      ) : rows.length === 0 ? (
        <EmptyState text="مفيش كتب محفوظة على جهازك لسه — من المكتبة دوس «حفظ» على أي كتاب." />
      ) : (
        <div className="space-y-2">
          {rows.map((b) => (
            <div key={b.bookId} className="rounded-xl bg-card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-bold">{b.title}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatBytes(b.size)} · {new Date(b.savedAt).toLocaleDateString("ar-EG")}
                  </p>
                </div>
                <HardDrive className="size-4 shrink-0 text-success" />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Button size="sm" onClick={() => void open(b.bookId)}>
                  <BookOpen className="size-4" /> افتح
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void remove(b)}>
                  <Trash2 className="size-4" /> مسح
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
