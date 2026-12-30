import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useAutoDraft, clearDraft } from "@/lib/form-draft";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { GRADES, phoneToEmail, SUPPORT_WHATSAPP } from "@/lib/consts";
import { accountExists } from "@/lib/account-lookup.functions";
import { createConfirmedAccount } from "@/lib/auth-admin.functions";
import { tracksForGrade, pathsOf, electivesOf } from "@/lib/tracks";

import { logActivity } from "@/lib/activity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PasswordInput } from "@/components/PasswordInput";
import { InstallButton } from "@/components/InstallPwa";
import { LogoMark } from "@/components/LogoMark";
import { passwordError } from "@/lib/password";
import { createResetRequest, requestResetByEmail } from "@/lib/password-reset.functions";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>) => ({
    next: typeof search.next === "string" && search.next.startsWith("/") ? search.next : undefined,
    mode: search.mode === "signup" ? ("signup" as const) : undefined,
    autologin: search.autologin === "1" ? ("1" as const) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "تسجيل الدخول | منصتك" },
      { name: "description", content: "سجّل دخولك أو أنشئ حساب طالب جديد على منصتك." },
      { property: "og:title", content: "تسجيل الدخول | منصتك" },
      { property: "og:description", content: "الدخول إلى منصتك للطلاب والمشرفين." },
      { property: "og:image", content: "https://www.mansitk.workers.dev/og-image.png" },
      { name: "twitter:image", content: "https://www.mansitk.workers.dev/cover.jpg" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { next, mode, autologin } = Route.useSearch();
  // الأدمن بيدخل من نفس الفورم العادي، وبيروح على اللوحة على طول
  const goAfterAuth = () => {
    if (next) {
      window.location.assign(next);
      return;
    }
    void (async () => {
      try {
        const { data: who } = await supabase.auth.getUser();
        if (who?.user) {
          const { data: role } = await supabase
            .from("user_roles")
            .select("role")
            .eq("user_id", who.user.id)
            .eq("role", "admin")
            .maybeSingle();
          if (role) {
            navigate({ to: "/admin" });
            return;
          }
        }
      } catch {
        /* لو الفحص فشل نروح للرئيسية */
      }
      navigate({ to: "/" });
    })();
  };
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(mode === "signup" ? "signup" : "login");

  // شاشة الافتتاح: الشتلة بتترسم الأول، وبعدها الفورم بيطلع من تحت
  const [intro, setIntro] = useState<"draw" | "form">("draw");

  // سحب يمين/شمال بيبدّل بين تسجيل الدخول وإنشاء حساب
  const swipeX = useRef<number | null>(null);
  const swipeY = useRef<number | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    swipeX.current = e.touches[0].clientX;
    swipeY.current = e.touches[0].clientY;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const x0 = swipeX.current;
    const y0 = swipeY.current;
    swipeX.current = null;
    swipeY.current = null;
    if (x0 == null || y0 == null) return;
    const dx = e.changedTouches[0].clientX - x0;
    const dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    // في RTL: «تسجيل الدخول» على اليمين — السحب لليمين بيرجّعله
    setTab(dx > 0 ? "login" : "signup");
  };
  useEffect(() => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => setIntro("form"), reduce ? 0 : 2900);
    return () => clearTimeout(t);
  }, []);

  // student login
  const [loginPhone, setLoginPhone] = useState("");
  const [loginPass, setLoginPass] = useState("");

  // student signup
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [grade, setGrade] = useState("");
  const [track, setTrack] = useState("");
  const [studyPath, setStudyPath] = useState("");
  const [elective, setElective] = useState("");
  const [pass, setPass] = useState("");

  // مسودة الدخول والتسجيل: بترجع بعد refresh، ومن غير كلمات السر أبدًا.
  useAutoDraft(
    "auth-login",
    { loginPhone },
    (saved) => {
      if (typeof saved.loginPhone === "string") setLoginPhone(saved.loginPhone);
    },
  );
  useAutoDraft(
    "auth-signup",
    { name, phone, grade, track, studyPath, elective },
    (saved) => {
      if (typeof saved.name === "string") setName(saved.name);
      if (typeof saved.phone === "string") setPhone(saved.phone);
      if (typeof saved.grade === "string") setGrade(saved.grade);
      if (typeof saved.track === "string") setTrack(saved.track);
      if (typeof saved.studyPath === "string") setStudyPath(saved.studyPath);
      if (typeof saved.elective === "string") setElective(saved.elective);
    },
    ["pass", "loginPass"],
  );


  // forgot password
  const [showForgot, setShowForgot] = useState(false);
  const [fName, setFName] = useState("");
  const [fPhone, setFPhone] = useState("");
  const [fNote, setFNote] = useState("");
  const [fEmail, setFEmail] = useState("");
  const [resetMode, setResetMode] = useState<"choose" | "email" | "admin">("choose");
  // الفلو الجديد: خطوة رقم → خطوة إيميل
  const [resetStep, setResetStep] = useState<"phone" | "email">("phone");
  const [checkingPhone, setCheckingPhone] = useState(false);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [phoneMsg, setPhoneMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [emailMsg, setEmailMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const requestResetByEmailFn = useServerFn(requestResetByEmail);

  // الخطوة 1: نتأكد إن الرقم مسجل قبل أي إرسال
  async function checkPhone() {
    const phone = fPhone.trim();
    if (!phone) return;
    setCheckingPhone(true);
    setPhoneMsg(null);
    try {
      const res = await fetch("/api/check-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        registered?: boolean;
        verifiedEmail?: string | null;
      };
      if (!res.ok) throw new Error("failed");
      if (!data.registered) {
        setPhoneMsg({ kind: "error", text: "الرقم ده مش مسجل عندنا — اتأكد من الرقم أو اعمل حساب جديد." });
        return;
      }
      setVerifiedEmail(data.verifiedEmail ?? null);
      setResetStep("email");
      setEmailMsg(null);
    } catch {
      setPhoneMsg({ kind: "error", text: "تعذّر التحقق من الرقم — جرّب تاني" });
    } finally {
      setCheckingPhone(false);
    }
  }

  // الخطوة 2 (حساب إيميله موثّق): بنبعت اللينك أوتوماتيك على الإيميل الموثّق
  async function sendToVerifiedEmail() {
    setBusy(true);
    setEmailMsg(null);
    try {
      const res = await fetch("/api/reset-send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: fPhone.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { sent?: boolean; masked?: string };
      if (res.ok && data.sent) {
        setEmailMsg({
          kind: "ok",
          text: `اتبعت على إيميلك ${data.masked || ""} — بص في الـSpam كمان. استخدم اللينك على طول قبل ما تنتهي صلاحيته.`,
        });
      } else {
        setEmailMsg({ kind: "error", text: "تعذّر الإرسال دلوقتي — جرّب تاني أو كلّم الدعم" });
      }
    } catch {
      setEmailMsg({ kind: "error", text: "تعذّر الإرسال دلوقتي — جرّب تاني" });
    } finally {
      setBusy(false);
    }
  }

  // الخطوة 2: نبعت الإيميل اللي المستخدم كتبه مع الطلب
  async function submitResetEmail() {
    const email = fEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setEmailMsg({ kind: "error", text: "اكتب إيميل صح" });
      return;
    }
    setBusy(true);
    setEmailMsg(null);
    try {
      const res = await fetch("/api/reset-send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: fPhone.trim(), email }),
      });
      const r = (await res.json().catch(() => ({}))) as {
        sent?: boolean;
        masked?: string;
        error?: string;
        message?: string;
      };
      if (!res.ok || !r.sent) {
        setEmailMsg({
          kind: "error",
          text:
            r.error === "EMAIL_MISMATCH"
              ? "الإيميل مش مطابق لإيميل الحساب — اكتب نفس الإيميل المسجل على حسابك"
              : r.error === "PHONE_NOT_REGISTERED"
                ? "الرقم ده مش مسجل عندنا — ارجع للخطوة الأولى"
                : r.message || "تعذّر تسجيل الطلب — جرّب تاني",
        });
        return;
      }
      setEmailMsg({ kind: "ok", text: `اتبعت على إيميلك ${r.masked || email} — بص في الـSpam كمان. استخدم اللينك على طول قبل ما تنتهي صلاحيته.` });
    } catch {
      setEmailMsg({ kind: "error", text: "تعذّر تسجيل الطلب — جرّب تاني" });
    } finally {
      setBusy(false);
    }
  }

  // استرجاع بالإيميل: سوبابيز بيبعت لينك، وبيرجع على /reset-password وفيه جلسة استرجاع
  async function sendEmailReset() {
    const email = fEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      toast.error("اكتب إيميل صح");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      toast.success("لو الإيميل ده مسجل عندنا، لينك تغيير الباسورد اتبعت — بص في الـSpam كمان");
      setFEmail("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذّر إرسال اللينك");
    } finally {
      setBusy(false);
    }
  }

  // دخول تلقائي بعد استرجاع كلمة السر: الرقم والباسورد الجديد بيتقرأوا من
  // sessionStorage (مش من الـURL)، بنملّي الخانات، ونسجّل الدخول، وبعدها بنمسحهم.
  useEffect(() => {
    if (loading || user) return;
    let payload: { phone?: string; password?: string } | null = null;
    try {
      const raw = sessionStorage.getItem("mansitk_autologin_v1");
      if (raw) payload = JSON.parse(raw);
      sessionStorage.removeItem("mansitk_autologin_v1");
    } catch {
      payload = null;
    }
    if (!payload?.phone || !payload?.password) return;
    setLoginPhone(payload.phone);
    setLoginPass(payload.password);
    setBusy(true);
    void (async () => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: phoneToEmail(payload!.phone!),
        password: payload!.password!,
      });
      setBusy(false);
      setLoginPass("");
      if (error || !data.user) {
        toast.error("الباسورد اتغيّر — اكتبه وسجّل دخولك");
        return;
      }
      await logActivity(data.user.id, "تسجيل دخول");
      toast.success("أهلاً بك 👋");
      goAfterAuth();
    })();
    // مرة واحدة بس عند فتح الصفحة
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  useEffect(() => {
    if (!loading && user) {
      if (next) window.location.assign(next);
      else navigate({ to: "/" });
    }
  }, [loading, user, navigate, next]);
  async function studentLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!loginPhone.trim() || !loginPass) {
      toast.error("رقم الهاتف وكلمة المرور مطلوبان");
      return;
    }
    if (!/^0\d{10}$/.test(loginPhone.trim())) {
      toast.error("رقم الهاتف لازم يكون 11 رقم ويبدأ بـ 0");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: phoneToEmail(loginPhone),
      password: loginPass,
    });

    if (error || !data.user) {
      setBusy(false);
      const msg = (error?.message ?? "").toLowerCase();
      const isRateLimit = /rate limit|too many|after \d+ seconds/i.test(msg);
      const isUnconfirmed = /email not confirmed|not confirmed/i.test(msg);
      const isNetwork = /failed to fetch|network|load failed|timeout|aborted/i.test(msg);
      const isServer = /500|502|503|504|internal|unavailable|database error/i.test(msg);
      const isBadCreds = /invalid login credentials|invalid_credentials|invalid grant/i.test(msg);

      if (isRateLimit) {
        toast.error("محاولات كثيرة في وقت قصير — استنى دقيقة وجرّب تاني.");
      } else if (isUnconfirmed) {
        toast.error("الإيميل/الحساب لسه مش متأكد — تواصل مع الإدارة عبر واتساب عشان يتفعّل.");
      } else if (isNetwork) {
        toast.error("مفيش اتصال بالسيرفر — اتأكد من الإنترنت (أو جرّب من غير VPN) وجرّب تاني.");
      } else if (isServer) {
        toast.error("السيرفر مش راد دلوقتي — جرّب بعد شوية، لو كمل تواصل مع الدعم.");
      } else if (isBadCreds) {
        // لو مفيش حساب بالرقم ده أصلاً: نحوله على إنشاء حساب بدل ما نقوله «رقم غلط»
        {
          try {
            const { exists } = await accountExists({ data: { phone: loginPhone.trim() } });
            if (exists === false) {
              setPhone(loginPhone.trim());
              setTab("signup");
              toast.error("مفيش حساب بالرقم ده — اعمل حساب في دقيقة 👇", { duration: 8000 });
              return;
            }
          } catch {
            /* لو الفحص نفسه فشل، نكمل بالرسالة العادية */
          }
        }
        toast.error("رقم الهاتف أو كلمة المرور غير صحيحة — جرّب تاني أو اطلب استرجاع كلمة السر.");
        setShowForgot(true);
      } else {
        toast.error(`تعذر تسجيل الدخول: ${error?.message ?? "سبب غير معروف"} — ابعت الرسالة دي للدعم.`);
        setShowForgot(true);
      }
      return;
    }

    // الحظر بيتقرا من دالة مخصوصة، لأن جداول المحظور بقت مقفولة على RLS
    const { data: bannedFlag } = await supabase.rpc("am_i_banned" as never);
    if (bannedFlag === true) {
      await supabase.auth.signOut();
      setBusy(false);
      toast.error("حسابك معلَّق — تواصل مع الدعم الفني");
      return;
    }

    await logActivity(data.user.id, "تسجيل دخول");
    setBusy(false);
    toast.success("أهلاً بك 👋");
    goAfterAuth();
  }

  
  
  async function studentSignup(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !phone.trim() || !grade) {
      toast.error("كل الحقول مطلوبة");
      return;
    }
    if (!track || !studyPath || !elective) {
      toast.error("اختر النظام الدراسي والمسار والمادة التخصصية");
      return;
    }

    if (!/^0\d{10}$/.test(phone.trim())) {
      toast.error("أدخل رقم هاتف صحيح (11 رقم يبدأ بـ 0)");
      return;
    }
    const pwErr = passwordError(pass);
    if (pwErr) {
      toast.error(pwErr);
      return;
    }

    setBusy(true);
    const { error } = await supabase.auth.signUp({
      email: phoneToEmail(phone),
      password: pass,
      options: {
        emailRedirectTo: window.location.origin,
        data: {
          name: name.trim(),
          phone: phone.trim(),
          grade,
          track,
          study_path: studyPath,
          elective,
        },

      },
    });
    if (error) {
      const m0 = error.message || "";
      // احتياطي: لو السبب حد الإيميلات (429) نعمل الحساب من الـAdmin API وندخل عادي
      if (/rate limit|over_email_send_rate_limit/i.test(m0)) {
        try {
          const created = await createConfirmedAccount({
            data: {
              phone: phone.trim(),
              password: pass,
              meta: { name: name.trim(), phone: phone.trim(), grade, track, study_path: studyPath, elective },
            },
          });
          if (created.ok) {
            const retry = await supabase.auth.signInWithPassword({
              email: phoneToEmail(phone),
              password: pass,
            });
            if (!retry.error) {
              setBusy(false);
              clearDraft("auth-signup");
              toast.success("تمام يا بطل، حسابك اتعمل ✅");
              navigate({ to: "/" });
              return;
            }
          }
        } catch {
          /* نكمل برسالة الخطأ العادية */
        }
      }
      setBusy(false);
      const m = error.message || "";
      toast.error(
        /already|exists|registered/i.test(m)
          ? "رقم الهاتف ده مسجَّل قبل كده — سجّل الدخول أو اطلب استعادة كلمة السر"
          : /password/i.test(m) && /weak|short|least/i.test(m)
            ? "كلمة المرور ضعيفة — 8 حروف على الأقل مع حرف كبير ورقم ورمز"
            : /email rate limit|over_email_send_rate_limit/i.test(m)
              ? "السيرفر مش قادر يبعت إيميل التأكيد دلوقتي (حد أقصى للإيميلات). جرّب بعد شوية أو كلّم الإدارة تفعّل حسابك."
              : /rate limit|too many/i.test(m)
                ? "محاولات كتيرة — استنى شوية وجرّب تاني"
              : /network|fetch/i.test(m)
                ? "الاتصال بالإنترنت ضعيف — جرّب تاني"
                : `تعذّر إنشاء الحساب: ${m || "خطأ غير معروف"}`,
      );
      return;
    }
    setBusy(false);
    toast.success("تمام يا بطل، حسابك اتعمل ✅");
    navigate({ to: "/" });
  }

  /** يبعت الطلب للإدارة داخل المنصة، ومع الاختيار كمان على واتساب. */
  async function sendResetRequest(withWhatsapp: boolean) {
    if (!fName.trim() || !/^0\d{10}$/.test(fPhone.trim())) {
      toast.error("الاسم ورقم الهاتف المسجَّل (11 رقم يبدأ بـ 0) مطلوبان");
      return;
    }
    // لو الرقم ده مش متسجل أصلاً، مفيش كلمة سر نسترجعها — نحوّله على إنشاء حساب
    try {
      const { exists } = await accountExists({ data: { phone: fPhone.trim() } });
      if (exists === false) {
        setPhone(fPhone.trim());
        setTab("signup");
        setShowForgot(false);
        toast.error("الرقم ده مش متسجل عندنا — اعمل حساب جديد في دقيقة 👇", { duration: 8000 });
        return;
      }
    } catch {
      /* لو الفحص فشل نكمل عادي */
    }
    setBusy(true);
    let created: { ok: boolean; error?: string } = { ok: false };
    try {
      created = await createResetRequest({
        data: { name: fName.trim(), phone: fPhone.trim(), note: fNote.trim() || undefined },
      });
    } catch {
      created = { ok: false, error: "REQUEST_FAILED" };
    }
    setBusy(false);
    if (!created.ok) {
      const m = created.error || "";
      toast.error(
        m.includes("TOO_MANY_REQUESTS")
          ? "بعتّ طلبات كتير النهاردة — استنى ساعة وجرّب تاني"
          : m.includes("INVALID_PHONE")
            ? "رقم الهاتف غير صحيح"
            : m.includes("INVALID_NAME")
              ? "اكتب اسمك بالكامل"
              : m.includes("INVALID_NOTE")
                ? "الملاحظة طويلة جدًا"
                : "تعذّر إرسال الطلب، حاول مرة أخرى",
      );
      return;
    }

    if (withWhatsapp) {
      const text = encodeURIComponent(
        `السلام عليكم أ/ عمر عبدالحكيم 👋\nنسيت كلمة المرور في منصتك.\nالاسم: ${fName.trim()}\nرقم الهاتف المسجَّل: ${fPhone.trim()}${
          fNote.trim() ? `\nملاحظة: ${fNote.trim()}` : ""
        }`,
      );
      window.open(`https://wa.me/${SUPPORT_WHATSAPP}?text=${text}`, "_blank", "noreferrer");
    }

    setReqSent(true);
    setFName("");
    setFNote("");
    setShowForgot(false);
    toast.success("استلمنا طلبك — هيوصلك لينك على واتساب نفس الرقم", { duration: 8000 });
  }

  // حالة عرض بسيطة بعد إرسال الطلب — مفيش أي لينك بيظهر على الشاشة
  const [reqSent, setReqSent] = useState(false);

  return (
    <div className="auth-page" data-intro={intro}>
      {/* شاشة الافتتاح: الشتلة بتترسم في النص، وبعدها فورم الدخول بيطلع من تحت */}
      <div className="auth-mark" aria-hidden="true">
        <LogoMark animate colored className="auth-mark-svg" />
      </div>

      <div className="auth-sheet">
      <header className="px-4 pb-1 pt-7 text-center">
        <p className="auth-wordmark">منصتك</p>
        <div className="mt-2 flex justify-center">
          <InstallButton variant="header" />
        </div>
      </header>

      <div className="mx-auto max-w-md px-4 py-6" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <Tabs
          value={tab}
          onValueChange={setTab}
        >
          {mode === "signup" && (
            <p className="mb-3 rounded-xl bg-surface px-3 py-2 text-center text-xs text-muted-foreground">
              لو عندك حساب،{" "}
              <button
                type="button"
                className="font-bold text-primary underline"
                onClick={() => setTab("login")}
              >
                سجّل دخول
              </button>
            </p>
          )}
          <TabsList className="auth-switch w-full">
            <TabsTrigger value="login">تسجيل الدخول</TabsTrigger>
            <TabsTrigger value="signup">إنشاء حساب</TabsTrigger>
          </TabsList>

          <TabsContent value="login">
            <form onSubmit={studentLogin} className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
              <h2 className="text-lg font-bold">🔑 دخول</h2>
              <Input
                placeholder="رقم الهاتف"
                inputMode="tel"
                value={loginPhone}
                onChange={(e) => setLoginPhone(e.target.value)}
              />
              <PasswordInput value={loginPass} onChange={setLoginPass} />
              <Button type="submit" disabled={busy} className="w-full">
                دخول
              </Button>
              <button
                type="button"
                onClick={() => {
                  setShowForgot((v) => !v);
                  if (!fPhone.trim() && loginPhone.trim()) setFPhone(loginPhone.trim());
                }}
                className="w-full text-center text-sm font-semibold text-primary underline-offset-4 hover:underline"
              >
                نسيت كلمة السر؟
              </button>
            </form>

            {showForgot && (
              <div className="mt-3 space-y-3 rounded-2xl bg-card p-4 shadow-card">
                <p className="text-sm font-bold">🔓 استعادة كلمة المرور</p>

                {resetStep === "phone" && (
                  <>
                    <p className="text-xs text-muted-foreground">
                      اكتب رقم الموبايل اللي مسجل بيه في المنصة.
                    </p>
                    <Input
                      placeholder="رقم الموبايل"
                      inputMode="tel"
                      value={fPhone}
                      onChange={(e) => {
                        setFPhone(e.target.value);
                        setPhoneMsg(null);
                      }}
                    />
                    <Button
                      type="button"
                      className="w-full"
                      disabled={checkingPhone || !fPhone.trim()}
                      onClick={() => void checkPhone()}
                    >
                      {checkingPhone ? "بنتأكد من الرقم…" : "تحقق من الرقم"}
                    </Button>
                    {phoneMsg?.kind === "error" && (
                      <div className="space-y-2 rounded-xl bg-destructive/10 p-3">
                        <p className="text-sm font-bold text-destructive">❌ {phoneMsg.text}</p>
                        <a
                          className="block text-center text-xs font-bold text-primary underline"
                          href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(
                            `السلام عليكم أ/ عمر 👋\nمحتاج مساعدة في استعادة كلمة السر.\nرقم الموبايل: ${fPhone.trim()}`,
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          كلّم الدعم على واتساب
                        </a>
                      </div>
                    )}
                  </>
                )}

                {resetStep === "email" && (
                  <>
                    <div className="flex items-center justify-between rounded-xl bg-surface px-3 py-2">
                      <p className="text-xs">
                        الرقم: <span className="font-bold" dir="ltr">{fPhone.trim()}</span>
                      </p>
                      <button
                        type="button"
                        className="text-xs font-bold text-primary underline"
                        onClick={() => {
                          setResetStep("phone");
                          setVerifiedEmail(null);
                          setEmailMsg(null);
                        }}
                      >
                        غيّر الرقم
                      </button>
                    </div>
                    {verifiedEmail ? (
                      <>
                        <p className="text-xs text-muted-foreground">
                          الرقم مسجل ✅ — هنبعت لينك تغيير الباسورد على إيميلك الموثّق{" "}
                          <span className="font-bold" dir="ltr">{verifiedEmail}</span>
                        </p>
                        <Button
                          type="button"
                          className="w-full"
                          disabled={busy}
                          onClick={() => void sendToVerifiedEmail()}
                        >
                          {busy ? "بنبعت…" : "ابعت اللينك على إيميلي"}
                        </Button>
                      </>
                    ) : (
                      <>
                        <p className="text-xs text-muted-foreground">
                          الرقم مسجل عندنا ✅ — اكتب الإيميل اللي عايز لينك تغيير الباسورد يوصله.
                        </p>
                        <Input
                          placeholder="الإيميل"
                          inputMode="email"
                          value={fEmail}
                          onChange={(e) => {
                            setFEmail(e.target.value);
                            setEmailMsg(null);
                          }}
                        />
                        <Button
                          type="button"
                          className="w-full"
                          disabled={busy || !fEmail.trim()}
                          onClick={() => void submitResetEmail()}
                        >
                          {busy ? "بنبعت…" : "ابعت لينك الاستعادة"}
                        </Button>
                      </>
                    )}
                    {emailMsg && (
                      <p
                        className={`rounded-xl p-3 text-sm font-bold ${
                          emailMsg.kind === "error"
                            ? "bg-destructive/10 text-destructive"
                            : "bg-success/10 text-success"
                        }`}
                      >
                        {emailMsg.kind === "error" ? "❌ " : "✅ "}
                        {emailMsg.text}
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </TabsContent>

          <TabsContent value="signup">
            <form onSubmit={studentSignup} className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
              <h2 className="text-lg font-bold">📝 تسجيل طالب جديد</h2>
              <Input placeholder="الاسم بالكامل" value={name} onChange={(e) => setName(e.target.value)} />
              <Input
                placeholder="رقم الهاتف"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <Select value={grade} onValueChange={setGrade}>
                <SelectTrigger>
                  <SelectValue placeholder="السنة الدراسية" />
                </SelectTrigger>
                <SelectContent>
                  {GRADES.map((g) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={track}
                onValueChange={(v) => {
                  setTrack(v);
                  setStudyPath("");
                  setElective("");
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="النظام الدراسي (عام / أزهر / بكالوريا)" />
                </SelectTrigger>
                <SelectContent>
                  {tracksForGrade(grade).map((t) => (
                    <SelectItem key={t.name} value={t.name}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {track && (
                <Select
                  value={studyPath}
                  onValueChange={(v) => {
                    setStudyPath(v);
                    setElective("");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="المسار / الشعبة" />
                  </SelectTrigger>
                  <SelectContent>
                    {pathsOf(track).map((p) => (
                      <SelectItem key={p.name} value={p.name}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {studyPath && (
                <Select value={elective} onValueChange={setElective}>
                  <SelectTrigger>
                    <SelectValue placeholder="المادة التخصصية" />
                  </SelectTrigger>
                  <SelectContent>
                    {electivesOf(track, studyPath).map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <label className="block text-sm font-bold">إنشاء كلمة سر جديدة</label>
              <PasswordInput
                value={pass}
                onChange={setPass}
                placeholder="إنشاء كلمة سر جديدة"
                showRules
              />

              <p className="text-xs text-muted-foreground">كل الحقول إجبارية ✅</p>
              <Button type="submit" disabled={busy} className="w-full">
                إنشاء الحساب
              </Button>
            </form>
          </TabsContent>

            {reqSent && !showForgot && (
              <div className="mt-3 space-y-2 rounded-2xl bg-card p-4 shadow-card">
                <p className="text-sm font-bold">✅ استلمنا طلبك</p>
                <p className="text-sm">هيتبعتلك لينك على واتساب رقمك في أقرب وقت. لو مش وصلك خلال ربع ساعة، كلمنا.</p>
                <p className="text-[11px] text-muted-foreground">
                  اللينك مبيظهرش على الشاشة عشان محدش يقدر يسترجع حساب برقم مش بتاعه.
                </p>
              </div>
            )}

        </Tabs>
      </div>

      {/* رقم الدعم: زرار واتساب صغير تحت في الجنب — على شاشة الدخول بس */}
      <a
        href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent("السلام عليكم، محتاج مساعدة في تسجيل الدخول على منصتك")}`}
        target="_blank"
        rel="noreferrer"
        aria-label="تواصل مع الدعم على واتساب"
        className="support-fab group fixed bottom-4 left-4 z-40 flex items-center gap-2.5 rounded-full border border-emerald-400/30 bg-card/95 px-3.5 py-2 text-xs font-semibold text-foreground shadow-card backdrop-blur transition-all hover:border-emerald-400/60 hover:bg-emerald-500/10 active:scale-95 sm:bottom-6 sm:left-6"
      >
        <span className="flex size-7 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm">
          <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
            <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.95 1.17-.17.2-.35.22-.65.07-.3-.15-1.27-.47-2.42-1.49-.9-.8-1.5-1.79-1.67-2.09-.17-.3-.02-.46.13-.61.15-.15.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.68-1.63-.93-2.23-.24-.58-.5-.5-.67-.5h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.35 5.1 4.57 3 .1.71.68 1.55.68.84 0 1.36-.6 1.63-.9.27-.3.27-.55.2-.6-.08-.05-.28-.2-.58-.35zM12.05 21.5h-.01a9.4 9.4 0 0 1-4.79-1.31l-.34-.2-3.56.93.95-3.47-.22-.36a9.38 9.38 0 0 1-1.44-5.01c0-5.18 4.22-9.4 9.41-9.4a9.35 9.35 0 0 1 6.65 2.76 9.32 9.32 0 0 1 2.75 6.65c0 5.19-4.22 9.41-9.4 9.41zM20.06 3.94A11.3 11.3 0 0 0 12.05.6C5.82.6.75 5.67.75 11.9c0 2 .52 3.95 1.51 5.67L.6 23.4l5.98-1.57a11.28 11.28 0 0 0 5.47 1.4h.01c6.22 0 11.29-5.07 11.29-11.3 0-3.02-1.18-5.86-3.29-7.99z"/>
          </svg>
        </span>
        <span className="leading-tight">
          محتاج مساعدة؟
          <span className="block whitespace-nowrap text-[10px] font-normal text-muted-foreground" dir="ltr">
            +20 100 961 0022
          </span>
        </span>
      </a>
      </div>
    </div>
  );
}
