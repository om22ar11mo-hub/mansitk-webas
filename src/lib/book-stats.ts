import { supabase } from "@/integrations/supabase/client";
import { recordBookEvent } from "@/lib/book-events.functions";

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

// رقم جلسة المتصفح: بيخلّي المشاهدة تتسجل مرة واحدة بس في الجلسة
function sessionId(): string {
  try {
    const key = "me_sid";
    let v = sessionStorage.getItem(key);
    if (!v) {
      v = crypto.randomUUID();
      sessionStorage.setItem(key, v);
    }
    return v;
  } catch {
    return "";
  }
}

async function track(bookId: string, eventType: "view" | "download") {
  try {
    await recordBookEvent({ data: { bookId, eventType, sessionId: sessionId() } });
  } catch {
    /* الإحصائيات مش لازم تعطل القراءة */
  }
}

export function countBookView(bookId: string) {
  void bump("increment_book_view", bookId);
  return track(bookId, "view");
}

export function countBookDownload(bookId: string) {
  void bump("increment_book_download", bookId);
  return track(bookId, "download");
}
