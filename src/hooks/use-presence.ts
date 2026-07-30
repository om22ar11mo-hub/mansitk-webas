import { useEffect, useRef } from "react";
import { useLocation } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { logActivity } from "@/lib/activity";
import { humanDuration, pageName } from "@/lib/page-names";

const HEARTBEAT_MS = 25_000;

/**
 * Tracks the signed-in user's presence (online / current page / last seen)
 * and writes page-visit entries with durations to the activity log.
 */
export function usePresenceTracker() {
  const { user } = useAuth();
  const location = useLocation();
  const path = location.pathname;

  const enteredAt = useRef<number>(Date.now());
  const currentPage = useRef<string>(pageName(path));

  // heartbeat + online flag
  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    async function beat(online = true) {
      if (cancelled) return;
      await supabase.from("user_presence").upsert(
        {
          user_id: user!.id,
          online,
          current_page: currentPage.current,
          last_seen: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );
    }

    // new session start
    void supabase.from("user_presence").upsert(
      {
        user_id: user.id,
        online: true,
        current_page: currentPage.current,
        session_started_at: new Date().toISOString(),
        last_seen: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    void logActivity(user.id, "فتح التطبيق", currentPage.current);

    const id = setInterval(() => void beat(true), HEARTBEAT_MS);

    const onHidden = () => {
      if (document.visibilityState === "hidden") {
        void beat(false);
        void logActivity(user.id, "أغلق التطبيق", currentPage.current);
      } else {
        void beat(true);
      }
    };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onHidden);

    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onHidden);
    };
  }, [user]);

  // page changes
  useEffect(() => {
    if (!user) return;
    const name = pageName(path);
    const prev = currentPage.current;
    const spent = Date.now() - enteredAt.current;

    if (prev && prev !== name && spent > 1500) {
      void logActivity(user.id, `غادر: ${prev}`, `مدة الجلوس ${humanDuration(spent)}`);
    }
    currentPage.current = name;
    enteredAt.current = Date.now();

    void logActivity(user.id, `فتح: ${name}`);
    void supabase.from("user_presence").upsert(
      {
        user_id: user.id,
        online: true,
        current_page: name,
        last_seen: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
  }, [path, user]);
}
