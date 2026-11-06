import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export interface DirectMessage {
  id: string;
  student_id: string;
  sender_id: string;
  from_admin: boolean;
  text: string;
  read_at: string | null;
  created_at: string;
}

/** رسائل الإدارة غير المقروءة للطالب المسجل */
export function useUnreadDMs(subscribe = true) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const uid = user?.id;

  useEffect(() => {
    if (!uid || !subscribe) return;
    const ch = supabase
      .channel(`dm-${uid}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "direct_messages", filter: `student_id=eq.${uid}` },
        () => {
          void qc.invalidateQueries({ queryKey: ["dm-unread", uid] });
          void qc.invalidateQueries({ queryKey: ["dm-thread", uid] });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [uid, qc, subscribe]);

  const q = useQuery({
    queryKey: ["dm-unread", uid],
    enabled: !!uid,
    refetchInterval: 15000,
    queryFn: async () => {
      if (!uid) return [];
      const { data, error } = await supabase
        .from("direct_messages")
        .select("*")
        .eq("student_id", uid)
        .eq("from_admin", true)
        .is("read_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as DirectMessage[];
    },
  });
  return { unread: q.data ?? [], count: q.data?.length ?? 0 };
}

/** إجمالي رسائل الطلاب غير المقروءة الواردة للإدارة */
export function useAdminUnreadDMs(subscribe = true) {
  const { isAdmin, user } = useAuth();
  const qc = useQueryClient();

  useEffect(() => {
    if (!isAdmin || !subscribe) return;
    const ch = supabase
      .channel(`admin-dms-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "direct_messages" },
        () => {
          void qc.invalidateQueries({ queryKey: ["admin", "unread-dms-count"] });
          void qc.invalidateQueries({ queryKey: ["admin-all-dms"] });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [isAdmin, qc, subscribe]);

  const q = useQuery({
    queryKey: ["admin", "unread-dms-count"],
    enabled: !!isAdmin && !!user,
    refetchInterval: 15000,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("direct_messages")
        .select("*", { count: "exact", head: true })
        .eq("from_admin", false)
        .is("read_at", null);
      if (error) return 0;
      return count ?? 0;
    },
  });

  return { count: q.data ?? 0 };
}
