import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { AppShell, SectionTitle } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/PasswordInput";

// صفحة «حط باسورد جديد»: بتفتح من لينك الاسترجاع اللي بيتبعت للطالب.
// supabase-js بيقرأ التوكن من الرابط ويعمل جلسة مؤقتة، وبعدها بنحدّث الباسورد.
// بنتحقق من التوكن مرة واحدة بس في كل تحميل للصفحة (لو الصفحة اتركّبت مرتين
// بنستنى نفس النتيجة بدل ما نبعت طلبين والتاني يلاقي التوكن مستهلك)
let verifyPromise: Promise<boolean> | null = null;

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "باسورد جديد | منصتك" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  // بنفرّق بين «لسه بنتأكد» و«اللينك فشل فعلاً» — عشان ميقولش للطالب
  // إن اللينك انتهى وهو لسه بيتحقق منه
  const [checking, setChecking] = useState(true);
  // لينك الأدمن ممكن يبقى له صلاحية أقصر من ٢٤ ساعة (&exp=)
  const [expiredByAdmin, setExpiredByAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");

  useEffect(() => {
    let cancelled = false;
    // الرابط ممكن ييجي بتوكن في الـhash (supabase بيقراه لوحده)،
    // أو بـtoken_hash في الـquery — وده بنتحقق منه إحنا عشان ميلفّش على دومين تاني.
    const verifyFromQuery = async () => {
      const params = new URLSearchParams(window.location.search);
      const tokenHash = params.get("token_hash");
      const type = params.get("type");
      const exp = Number(params.get("exp") ?? 0);
      if (exp && Number.isFinite(exp) && Date.now() > exp) {
        if (!cancelled) {
          setExpiredByAdmin(true);
          setChecking(false);
        }
        return;
      }
      if (!tokenHash || !type) {
        // مفيش توكن في الرابط: ممكن supabase يكون قراه من الـhash أو فيه جلسة شغالة
        if (!cancelled) setChecking(false);
        return;
      }
      if (!verifyPromise) {
        // محاولة أولى، وبعدها محاولة تانية بعد لحظة (لو الطلب اتقطع أو اتكرر)
        verifyPromise = (async () => {
          for (let attempt = 0; attempt < 2; attempt++) {
            const { error } = await supabase.auth.verifyOtp({
              token_hash: tokenHash,
              type: type as "recovery",
            });
            if (!error) return true;
            if (attempt === 0) await new Promise((r) => setTimeout(r, 700));
          }
          return false;
        })();
      }
      const ok = await verifyPromise;
      if (cancelled) return;
      if (ok) {
        setReady(true);
        setChecking(false);
        // بنشيل التوكن من الرابط بعد ما اتحقق، عشان الريفريش مايحاولش تاني
        try {
          window.history.replaceState({}, "", "/reset-password");
        } catch {
          /* ignore */
        }
        return;
      }
      // لو التحقق فشل بس فيه جلسة موجودة أصلاً، نكمّل بيه
      const { data } = await supabase.auth.getSession();
      if (!cancelled) {
        if (data.session) setReady(true);
        setChecking(false);
      }
    };
    void verifyFromQuery();
    const check = async () => {
      const { data } = await supabase.auth.getSession();
      if (!cancelled && data.session) setReady(true);
    };
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") setReady(true);
    });
    void check();
    const t = setTimeout(check, 1500);
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
      clearTimeout(t);
    };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pass.length < 8) {
      toast.error("كلمة المرور لازم 8 حروف على الأقل");
      return;
    }
    if (pass !== confirm) {
      toast.error("الكلمتين مش زي بعض");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pass });
    setBusy(false);
    if (error) {
      toast.error(`تعذر تغيير الباسورد: ${error.message}`);
      return;
    }
    // بعد التغيير: بنوديه على تسجيل الدخول والرقم والباسورد الجديد جاهزين،
    // ونسجّل دخوله تلقائي. الباسورد بيتنقل في sessionStorage لنفس التاب بس —
    // ممنوع يتحط في الـURL عشان ميتسجلش في التاريخ ولا يتشارك بالغلط.
    try {
      const { data: userData } = await supabase.auth.getUser();
      const email = userData.user?.email ?? "";
      const phone = /^s(\d{11})@/.exec(email)?.[1] ?? "";
      if (phone) {
        sessionStorage.setItem(
          "mansitk_autologin_v1",
          JSON.stringify({ phone, password: pass }),
        );
      }
    } catch {
      // لو فشل، هيقدر يدخل عادي بالرقم والباسورد اللي كتبه
    }
    await supabase.auth.signOut().catch(() => undefined);
    toast.success("تمام، الباسورد اتغيّر ✅ — بندخّلك دلوقتي");
    window.location.assign("/auth");
  }

  return (
    <AppShell>
      <SectionTitle icon="🔑" title="حط باسورد جديد" />
      <form onSubmit={submit} className="mx-auto mt-4 max-w-md space-y-3 rounded-2xl bg-card p-4 shadow-card">
        {expiredByAdmin ? (
          <p className="text-sm text-muted-foreground">
            اللينك ده انتهت صلاحيته. اطلب من المدرّس أو الدعم يبعتلك لينك جديد.
          </p>
        ) : checking ? (
          <p className="text-sm text-muted-foreground">بنتأكد من اللينك…</p>
        ) : !ready ? (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              اللينك مش صالح أو انتهت صلاحيته. اطلب لينك جديد من صفحة الدخول ← «نسيت كلمة السر».
            </p>
            <Button type="button" variant="outline" className="w-full" onClick={() => navigate({ to: "/auth" })}>
              اطلب لينك جديد
            </Button>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">اكتب باسورد جديد لحسابك (8 حروف على الأقل).</p>
            <PasswordInput value={pass} onChange={setPass} />
            <Input
              type="password"
              placeholder="اكتب الباسورد تاني"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
            <Button type="submit" disabled={busy} className="w-full">
              حفظ الباسورد
            </Button>
          </>
        )}
      </form>
    </AppShell>
  );
}
