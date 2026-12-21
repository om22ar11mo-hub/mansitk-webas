/** شاشة أول ما التطبيق يفتح من غير نت: بتعرض آخر كتاب و«اللي حمّلته» على طول. */
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { listSavedBooks, type SavedBook } from "@/lib/offline-books";
import { readLastBook } from "@/lib/session-cache";

export function OfflineHome() {
  const [saved, setSaved] = useState<SavedBook[] | null>(null);
  const last = readLastBook();

  useEffect(() => {
    void listSavedBooks()
      .then(setSaved)
      .catch(() => setSaved([]));
  }, []);

  const lastSaved = last ? saved?.find((b) => b.bookId === last.id) : undefined;
  const title = lastSaved?.title ?? last?.title ?? "";

  return (
    <div dir="rtl" className="min-h-screen bg-background px-4 pb-12 pt-8">
      <div className="mx-auto max-w-md">
        <p className="text-center text-3xl">📴</p>
        <h1 className="mt-2 text-center text-lg font-extrabold">إنت أوفلاين — بس مذاكرتك معاك</h1>
        <p className="mt-2 text-center text-xs leading-6 text-muted-foreground">
          الكتب اللي حمّلتها أو فتحتها بتفتح من غير نت. أول ما الاتصال يرجع، كل حاجة هتتحدث لوحدها.
        </p>

        {last?.id && (
          <a
            href={`/read/${last.id}`}
            className="mt-6 flex min-h-[56px] w-full items-center justify-center rounded-2xl bg-primary px-4 text-sm font-extrabold text-primary-foreground"
          >
            افتح آخر كتاب{title ? `: ${title.slice(0, 30)}` : ""}
          </a>
        )}

        <Link
          to="/offline"
          className="mt-3 flex min-h-[52px] w-full items-center justify-center rounded-2xl border border-border bg-secondary px-4 text-sm font-bold text-secondary-foreground"
        >
          اللي حمّلته{saved ? ` (${saved.length})` : ""}
        </Link>

        {saved && saved.length > 0 && (
          <div className="mt-6 space-y-2">
            <p className="text-xs font-extrabold">كتبك المحفوظة</p>
            {saved.slice(0, 8).map((b) => (
              <a
                key={b.bookId}
                href={`/read/${b.bookId}`}
                className="block rounded-2xl bg-card px-4 py-3 text-sm font-bold shadow-card"
              >
                {b.title}
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
