import { useEffect, useState } from "react";
import { BellRing, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type Perm = NotificationPermission | "unsupported";

/** تفعيل الإشعارات + تجربة إشعار محلي (الأساس بس — الإرسال من السيرفر لاحقًا). */
export function NotificationsSetup() {
  const [perm, setPerm] = useState<Perm>("default");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPerm("unsupported");
      return;
    }
    setPerm(Notification.permission);
  }, []);

  async function enable() {
    if (!("Notification" in window)) return;
    setBusy(true);
    try {
      const result = await Notification.requestPermission();
      setPerm(result);
      if (result === "granted") toast.success("الإشعارات اتفعّلت");
      else if (result === "denied") toast.error("الإشعارات مرفوضة من إعدادات المتصفح");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker?.ready;
      if (!reg) {
        toast.error("التطبيق مش مجهّز — جرّب تحديث الصفحة");
        return;
      }
      await reg.showNotification("منصتك", {
        body: "الإشعارات شغالة ✅ هنبلّغك بأي جديد",
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        dir: "rtl",
        lang: "ar",
        tag: "test",
        data: { url: "/" },
      });
      toast.success("بعتنالك إشعار تجربة");
    } catch {
      toast.error("تعذّر إرسال الإشعار");
    } finally {
      setBusy(false);
    }
  }

  if (perm === "unsupported") return null;

  return (
    <div className="mt-5 space-y-2 rounded-2xl bg-card p-4 shadow-card">
      <p className="text-sm font-extrabold">🔔 الإشعارات</p>
      {perm === "granted" ? (
        <>
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-success">
            <CheckCircle2 className="size-3.5" /> الإشعارات مفعّلة
          </p>
          <Button variant="secondary" className="w-full" onClick={() => void test()} disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
            جرّب إشعار
          </Button>
        </>
      ) : perm === "denied" ? (
        <p className="text-[11px] leading-5 text-muted-foreground">
          الإشعارات مرفوضة. لو حابب تفعّلها: من إعدادات المتصفح → إعدادات الموقع → الإشعارات →
          السماح.
        </p>
      ) : (
        <>
          <p className="text-[11px] leading-5 text-muted-foreground">
            فعّل الإشعارات عشان يوصلك جديد المنصة أول ما ينزل.
          </p>
          <Button className="w-full" onClick={() => void enable()} disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
            فعّل الإشعارات
          </Button>
        </>
      )}
    </div>
  );
}
