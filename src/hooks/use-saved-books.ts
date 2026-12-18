import { useCallback, useEffect, useState } from "react";
import { listSavedBooks, type SavedBook } from "@/lib/offline-books";

/**
 * حالة «محفوظ» بتيجي من الملفات اللي فعلاً على الجهاز (IndexedDB + الكاش)،
 * مش من متغير في الذاكرة. وبتتحدث لوحدها لما ترجع للصفحة أو تعمل reload.
 */
export function useSavedBooks() {
  const [rows, setRows] = useState<SavedBook[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const list = await listSavedBooks();
    setRows(list);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const ids = rows.map((r) => r.bookId);
  return {
    rows,
    ids,
    loading,
    refresh,
    isSaved: (bookId: string) => ids.includes(bookId),
    total: rows.reduce((s, r) => s + r.size, 0),
  };
}
