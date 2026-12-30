import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

/**
 * كارت «الزميل» على الرئيسية — الوحيد اللي ليه كارت برّه.
 * بيسأل الطالب يشرح مرة أو مرتين في اليوم، والكارت بيقول لو عنده سؤال جديد.
 */
export function CompanionCard() {
  const { user } = useAuth();
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (!user) return;
    void supabase
      .from("subject_chat_messages")
      .select("created_at")
      .eq("user_id", user.id)
      .eq("subject", "الزميل")
      .order("created_at", { ascending: false })
      .limit(1)
      .then(({ data, error }) => {
        if (error) return;
        const last = (data as { created_at: string }[] | null)?.[0];
        setWaiting(!last || Date.now() - Date.parse(last.created_at) > 6 * 3600_000);
      });
  }, [user]);

  return (
    <Link
      to="/subjects"
      className="mt-4 flex items-center gap-3 rounded-3xl bg-[#1d5557] p-4 text-white shadow-card"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[#fbf4e8] text-2xl">🙋</span>
      <span className="min-w-0 flex-1 text-right">
        <span className="block text-[15px] font-extrabold">الزميل</span>
        <span className="block text-[12px] text-white/85">
          {waiting ? "عنده سؤال ليك — اشرحله وأنا أسمعك" : "كمّل مراجعتك معاه"}
        </span>
      </span>
      {waiting && <span className="size-2.5 shrink-0 rounded-full bg-[#f6c445]" aria-label="سؤال جديد" />}
    </Link>
  );
}
