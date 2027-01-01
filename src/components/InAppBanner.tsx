/** بانر إشعار زي إشعار الموبايل جوة المنصة — للإعلانات العامة والرسايل الخاصة بنفس الشكل */
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { Bell, BookOpen, MessageCircle, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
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

export function InAppBanner({ inline = false }: { inline?: boolean } = {}) {
  const router = useRouter();
  const { unread: anns } = useUnreadAnnouncements();
  const { unread: dms } = useUnreadDMs(false);
  const [shown, setShown] = useState<string[] | null>(null);
  // آخر ملف نزل على المنصة — بيظهر كبانر منزلق زي إشعار التطبيقات
  const [latestBook, setLatestBook] = useState<{
    slug: string;
    title: string;
    subject: string | null;
    grade: string | null;
    material_type: string | null;
  } | null>(null);

  useEffect(() => {
    void supabase
      .from("books")
      .select("slug, title, subject, grade, material_type")
      .not("slug", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (data && data[0]) setLatestBook(data[0] as typeof latestBook);
      }, () => undefined);
  }, []);

  useEffect(() => {
    setShown(readShown());
  }, []);

  const items = useMemo(
    () => [
      ...(latestBook
        ? [
            {
              id: `book:${latestBook.slug}`,
              kind: "book" as const,
              title: `تم نزول ${latestBook.material_type && latestBook.material_type !== "كتاب" ? latestBook.material_type : "كتاب"}: ${latestBook.title}`,
              body: [latestBook.subject, latestBook.grade].filter(Boolean).join(" · ") || "اتاح دلوقتي على منصتك",
              at: new Date().toISOString(),
              slug: latestBook.slug,
            },
          ]
        : []),
      ...dms.map((m) => ({ id: `dm:${m.id}`, kind: "dm" as const, title: "رسالة جديدة من الإدارة", body: m.text, at: m.created_at })),
      ...anns.map((a) => ({
        id: `ann:${a.id}`,
        kind: "ann" as const,
        title: a.created_by?.trim() ? `إعلان جديد من ${a.created_by.trim()}` : "إعلان جديد",
        body: a.title,
        at: a.created_at,
      })),
    ].sort((a, b) => b.at.localeCompare(a.at)),
    [dms, anns, latestBook],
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
    const t = setTimeout(() => dismiss(current.id), current.kind === "book" ? 7000 : 12000);
    return () => clearTimeout(t);
  }, [current?.id]);

  if (!current) return null;
  const Icon = current.kind === "dm" ? MessageCircle : current.kind === "book" ? BookOpen : Bell;
  function openCurrent() {
    if (!current) return;
    dismiss(current.id);
    if (current.kind === "book" && "slug" in current) {
      router.navigate({ to: "/b/$slug", params: { slug: (current as { slug: string }).slug } });
    } else {
      router.navigate({ to: current.kind === "dm" ? "/messages" : "/announcements" });
    }
  }

  // جوه المحتوى (التصميم الجديد): شريط رفيع بسطر واحد، مش كارت كبير فوق أول الشاشة
  if (inline) {
    return (
      <div className="mb-2.5">
        <div
          role="button"
          tabIndex={0}
          onClick={openCurrent}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") openCurrent();
          }}
          className="g4-notice-strip"
        >
          <span className="g4-notice-icon">
            <Icon className="size-4" />
          </span>
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold">{current.title}</span>
          <button
            type="button"
            aria-label="إغلاق الإشعار"
            onClick={(e) => {
              e.stopPropagation();
              dismiss(current.id);
            }}
            className="grid size-6 shrink-0 place-items-center rounded-full text-current opacity-70 hover:opacity-100"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-x-0 top-3 z-[90] flex justify-center px-3 animate-in slide-in-from-top-4 fade-in duration-300"
      onTouchStart={(e) => {
        (e.currentTarget as HTMLElement).dataset["sy"] = String(e.touches[0].clientY);
      }}
      onTouchEnd={(e) => {
        const start = Number((e.currentTarget as HTMLElement).dataset["sy"] ?? 0);
        const end = e.changedTouches[0]?.clientY ?? start;
        if (start && start - end > 24) dismiss(current.id);
      }}
    >
      <div className="flex w-full max-w-md items-start gap-3 rounded-2xl border border-border bg-card/95 p-3 shadow-card backdrop-blur">
        <button type="button" className="flex min-w-0 flex-1 items-start gap-3 text-right" onClick={openCurrent}>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Icon className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                {current.kind === "dm" ? "رسالة خاصة" : current.kind === "book" ? "ملف جديد" : "إعلان عام"}
              </span>
              <span className="text-[10px] text-muted-foreground">منصتك · دلوقتي</span>
            </span>
            <span className="mt-1 line-clamp-2 block text-sm font-extrabold leading-snug">{current.title}</span>
            <span className="line-clamp-1 block text-xs text-muted-foreground">{current.body}</span>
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
