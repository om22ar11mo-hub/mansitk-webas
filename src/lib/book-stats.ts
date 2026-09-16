import { supabase } from "@/integrations/supabase/client";

type RpcName = "increment_book_view" | "increment_book_download";

async function bump(fn: RpcName, bookId: string) {
  try {
    // الدوال دي مضافة في قاعدة البيانات بعد توليد الأنواع
    await (supabase.rpc as unknown as (n: string, a: Record<string, unknown>) => Promise<unknown>)(
      fn,
      { _book_id: bookId },
    );
  } catch {
    /* العدّاد مش لازم يعطل القراءة */
  }
}

export const countBookView = (bookId: string) => bump("increment_book_view", bookId);
export const countBookDownload = (bookId: string) => bump("increment_book_download", bookId);
