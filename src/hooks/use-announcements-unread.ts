import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

const SEEN_IDS_KEY = "ebda2:announcements:seen-ids";
const SEEN_EVENT = "ebda2:announcements:seen-changed";

export interface AnnouncementLite {
  id: string;
  title: string;
  created_by: string;
  created_at: string;
}

function readSeenIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(SEEN_IDS_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeSeenIds(ids: string[]) {
  window.localStorage.setItem(SEEN_IDS_KEY, JSON.stringify(ids.slice(-300)));
  window.dispatchEvent(new Event(SEEN_EVENT));
}

/** Reactive list of announcement ids the student has already opened. */
function useSeenIds() {
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    const sync = () => setIds(readSeenIds());
    sync();
    window.addEventListener(SEEN_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SEEN_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const markSeen = useCallback((newIds: string[]) => {
    const current = readSeenIds();
    const merged = Array.from(new Set([...current, ...newIds]));
    if (merged.length !== current.length) writeSeenIds(merged);
  }, []);

  return { ids, markSeen };
}

/** All announcements (light columns) — shared cache with the badge + toast. */
export function useAnnouncementsFeed() {
  return useQuery({
    queryKey: ["announcements", "feed"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("announcements")
        .select("id, title, created_by, created_at")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as AnnouncementLite[];
    },
    refetchInterval: 60_000,
  });
}

/** Only announcements the student has never opened. */
export function useUnreadAnnouncements() {
  const { data } = useAnnouncementsFeed();
  const { ids } = useSeenIds();
  const seen = new Set(ids);
  const unread = (data ?? []).filter((a) => !seen.has(a.id));
  return { unread, count: unread.length };
}

/** Marks everything currently loaded as read (call from the announcements page). */
export function useMarkAnnouncementsSeen() {
  const { data } = useAnnouncementsFeed();
  const { markSeen } = useSeenIds();
  useEffect(() => {
    if (!data || data.length === 0) return;
    markSeen(data.map((a) => a.id));
  }, [data, markSeen]);
}

const TOASTED_KEY = "ebda2:announcements:toasted";

/** Gentle one-time toast per new announcement: "إعلان جديد من المطور فلان". */
export function useAnnouncementToast() {
  const { unread } = useUnreadAnnouncements();

  useEffect(() => {
    if (unread.length === 0) return;
    let toasted: string[] = [];
    try {
      const raw = JSON.parse(window.localStorage.getItem(TOASTED_KEY) ?? "[]");
      toasted = Array.isArray(raw) ? raw : [];
    } catch {
      toasted = [];
    }
    const fresh = unread.filter((a) => !toasted.includes(a.id));
    if (fresh.length === 0) return;

    for (const a of fresh.slice(0, 3)) {
      const author = a.created_by?.trim();
      toast(author ? `📢 إعلان جديد من المطور ${author}` : "📢 يوجد إعلان جديد", {
        description: a.title,
        duration: 6000,
      });
    }
    window.localStorage.setItem(
      TOASTED_KEY,
      JSON.stringify([...toasted, ...fresh.map((a) => a.id)].slice(-300)),
    );
  }, [unread]);
}
