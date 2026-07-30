import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

const SEEN_KEY = "ebda2:announcements:seen-at";

export interface AnnouncementLite {
  id: string;
  title: string;
  created_by: string;
  created_at: string;
}

function getSeenAt() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(SEEN_KEY);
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

/** Number of announcements published after the student last opened the page. */
export function useUnreadAnnouncements() {
  const { data } = useAnnouncementsFeed();
  const seenAt = getSeenAt();
  const unread = (data ?? []).filter((a) => !seenAt || a.created_at > seenAt);
  return { unread, count: unread.length };
}

/** Marks everything as read (call from the announcements page). */
export function useMarkAnnouncementsSeen() {
  const qc = useQueryClient();
  const { data } = useAnnouncementsFeed();
  useEffect(() => {
    if (!data) return;
    const newest = data[0]?.created_at ?? new Date().toISOString();
    window.localStorage.setItem(SEEN_KEY, newest);
    qc.invalidateQueries({ queryKey: ["announcements", "feed"] });
  }, [data, qc]);
}

const TOASTED_KEY = "ebda2:announcements:toasted";

/** Gentle one-time toast per new announcement: "إعلان جديد من المطور فلان". */
export function useAnnouncementToast() {
  const { unread } = useUnreadAnnouncements();

  useEffect(() => {
    if (unread.length === 0) return;
    let toasted: string[] = [];
    try {
      toasted = JSON.parse(window.localStorage.getItem(TOASTED_KEY) ?? "[]");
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
      JSON.stringify([...toasted, ...fresh.map((a) => a.id)].slice(-100)),
    );
  }, [unread]);
}
