// شريط بيظهر للأدمن وهو بيعاين المنصة كطالب — بيرجّعه لحسابه في أي وقت.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const KEY = "mansitk-admin-session";
const NAME_KEY = "mansitk-impersonated-name";

export function ImpersonationBanner() {
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(KEY)) setName(localStorage.getItem(NAME_KEY) || "طالب");
    } catch {
      /* ignore */
    }
  }, []);

  if (!name) return null;

  async function back() {
    setBusy(true);
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { access_token: string; refresh_token: string };
      const { error } = await supabase.auth.setSession({
        access_token: saved.access_token,
        refresh_token: saved.refresh_token,
      });
      if (error) throw error;
      localStorage.removeItem(KEY);
      localStorage.removeItem(NAME_KEY);
      // صفحة الحساب بتفتح عادي وبعدها زرار اللوحة موجود فيها
      window.location.assign("/account");
    } catch {
      localStorage.removeItem(KEY);
      localStorage.removeItem(NAME_KEY);
      window.location.assign("/auth");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-x-0 top-0 z-[60] flex items-center justify-between gap-2 bg-amber-500 px-3 py-2 text-xs font-extrabold text-black shadow-lg">
      <span className="truncate">👁️ بتشوف المنصة كـ {name}</span>
      <button
        type="button"
        onClick={() => void back()}
        disabled={busy}
        className="shrink-0 rounded-lg bg-black/80 px-3 py-1 text-white disabled:opacity-60"
      >
        رجوع للأدمن
      </button>
    </div>
  );
}
