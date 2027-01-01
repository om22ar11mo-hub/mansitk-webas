// قسم الإشعارات في لوحة صاحب المنصة: زرار يبعت إشعار تجريبي حقيقي على أجهزته.
// النداء محمي بجلسة صاحب المنصة على السيرفر (/api/push/test) — الواجهة بتعرض النتيجة بس.
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type Result =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "done"; sent: number; failed: number; removed: number; target: "owner" | "all" }
  | { kind: "error"; message: string };

export function OwnerPushTest() {
  const [state, setState] = useState<Result>({ kind: "idle" });

  async function send() {
    setState({ kind: "sending" });
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      const res = await fetch("/api/push/test", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          title: "منصتك — إشعار تجريبي",
          body: "لو وصلتك الرسالة دي، الإشعارات شغالة ✅",
        }),
      });
      if (!res.ok) {
        throw new Error(
          res.status === 401 || res.status === 404
            ? "الجلسة انتهت — اعمل تحديث للصفحة وادخل تاني"
            : `مشكلة في السيرفر (${res.status})`,
        );
      }
      const json = (await res.json()) as {
        sent: number;
        failed: number;
        removed: number;
        target: "owner" | "all";
      };
      setState({
        kind: "done",
        sent: json.sent ?? 0,
        failed: json.failed ?? 0,
        removed: json.removed ?? 0,
        target: json.target ?? "all",
      });
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }

  const sending = state.kind === "sending";

  return (
    <div className="rounded-2xl bg-card p-3 shadow-card">
      <p className="text-xs font-extrabold">🔔 الإشعارات</p>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
        بيبعت إشعار واحد على أجهزتك المسجّلة عشان تتأكد إنه بيظهر على التليفون.
      </p>

      <button
        type="button"
        onClick={send}
        disabled={sending}
        className="mt-2 w-full rounded-xl bg-primary px-3 py-2 text-xs font-extrabold text-primary-foreground transition disabled:opacity-60 sm:w-auto sm:px-5"
      >
        {sending ? "بيبعت…" : "ابعت إشعار تجريبي"}
      </button>

      {state.kind === "done" && (
        <p className="mt-2 text-[11px] font-bold">
          {state.sent > 0 ? (
            <span className="text-primary">اتبعت لـ {state.sent} جهاز ✅</span>
          ) : state.failed > 0 ? (
            <span className="text-destructive">فشل على {state.failed} جهاز ❌</span>
          ) : (
            <span className="text-muted-foreground">مفيش أجهزة مسجّلة لسه — سجّل دخول من التطبيق الأول.</span>
          )}
          {state.failed > 0 && state.sent > 0 && (
            <span className="text-destructive"> • فشل على {state.failed}</span>
          )}
          {state.target === "all" && state.sent > 0 && (
            <span className="text-muted-foreground"> (اتبعت لكل الأجهزة المسجّلة)</span>
          )}
        </p>
      )}

      {state.kind === "error" && (
        <p className="mt-2 text-[11px] font-bold text-destructive">مقدرتش أبعت: {state.message}</p>
      )}
    </div>
  );
}
