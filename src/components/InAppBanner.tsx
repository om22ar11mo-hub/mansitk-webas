/** بانر إشعار زي إشعار الموبايل جوة المنصة — للإعلانات العامة والرسايل الخاصة بنفس الشكل */
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { Bell, MessageCircle, X } from "lucide-react";
import { useUnreadAnnouncements } from "@/hooks/use-announcements-unread";
import { useUnreadDMs } from "@/hooks/use-direct-messages";

const KEY = "mansatk:banner:shown";

function readShown(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function InAppBanner() {
  const router = useRouter();
  const { unread: anns } = useUnreadAnnouncements();
  const { unread: dms } = useUnreadDMs(false);
  const [shown, setShown] = useState<string[] | null>(null);

  useEffect(() => {
    setShown(readShown());
  }, []);

  const items = useMemo(
    () => [
      ...dms.map((m) => ({ id: `dm:${m.id}`, kind: "dm" as const, title: "رسالة جديدة من الإدارة", body: m.text, at: m.created_at })),
      ...anns.map((a) => ({
        id: `ann:${a.id}`,
        kind: "ann" as const,
        title: a.created_by?.trim() ? `إعلان جديد من ${a.created_by.trim()}` : "إعلان جديد",
        body: a.title,
        at: a.created_at,
      })),
    ].sort((a, b) => b.at.localeCompare(a.at)),
    [dms, anns],
  );

  const current = shown ? items.find((i) => !shown.includes(i.id)) : undefined;

  function dismiss(id: string) {
    const next = [...readShown(), id].slice(-500);
    localStorage.setItem(KEY, JSON.stringify(next));
    setShown(next);
  }

  useEffect(() => {
    if (!current) return;
    try {
      navigator.vibrate?.(60);
    } catch {
      /* ignore */
    }
    const t = setTimeout(() => dismiss(current.id), 12000);
    return () => clearTimeout(t);
  }, [current?.id]);

  if (!current) return null;
  const Icon = current.kind === "dm" ? MessageCircle : Bell;

  return (
    <div className="fixed inset-x-0 top-3 z-[90] flex justify-center px-3 animate-in slide-in-from-top-4 fade-in duration-300">
      <div className="flex w-full max-w-md items-start gap-3 rounded-2xl border border-border bg-card/95 p-3 shadow-card backdrop-blur">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-start gap-3 text-right"
          onClick={() => {
            dismiss(current.id);
            router.navigate({ to: current.kind === "dm" ? "/messages" : "/announcements" });
          }}
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Icon className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                {current.kind === "dm" ? "رسالة خاصة" : "إعلان عام"}
              </span>
              <span className="text-[10px] text-muted-foreground">منصتك · دلوقتي</span>
            </span>
            <span className="mt-1 block text-sm font-extrabold">{current.title}</span>
            <span className="line-clamp-2 block text-xs text-muted-foreground">{current.body}</span>
          </span>
        </button>
        <button
          type="button"
          aria-label="إغلاق الإشعار"
          onClick={() => dismiss(current.id)}
          className="rounded-full p-1 text-muted-foreground hover:bg-muted"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
