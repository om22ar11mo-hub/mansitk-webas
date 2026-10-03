import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

const PREFIX = "mansatk:device:";

/** Call right before a fresh sign-in so the new device claims the account. */
export function clearDeviceTokens() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}

/** الطالب يفتح من جهاز واحد بس — المشرفين معفيين. */
export function useSingleDevice() {
  const { user, profile, isAdmin, signOut } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!user || !profile || isAdmin) return;
    const key = PREFIX + user.id;
    let token = localStorage.getItem(key);
    let stopped = false;

    const claim = async () => {
      token = crypto.randomUUID();
      localStorage.setItem(key, token);
      await supabase.from("profiles").update({ active_session: token }).eq("id", user.id);
    };

    const check = async () => {
      if (stopped) return;
      const { data } = await supabase.from("profiles").select("active_session").eq("id", user.id).maybeSingle();
      if (!data) return;
      if (!data.active_session || !token) return claim();
      if (data.active_session !== token) {
        stopped = true;
        localStorage.removeItem(key);
        toast.error("حسابك اتفتح من جهاز تاني 📱 عشان أمان حسابك قفلنا الجهاز ده. الحساب بيشتغل على جهاز واحد بس.", { duration: 10000 });
        await signOut();
        router.navigate({ to: "/auth" });
      }
    };

    void check();
    const t = setInterval(check, 20000);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      stopped = true;
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [user?.id, profile?.id, isAdmin]);
}
